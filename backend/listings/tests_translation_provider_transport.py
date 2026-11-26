import json
import socket
import ssl
from urllib.error import URLError
from unittest.mock import Mock, patch

from django.test import SimpleTestCase

from listings.services.ai_suggestions import ProviderTransportError, _request_completion, _transport_diagnostic


class TranslationProviderTransportTests(SimpleTestCase):
    def _response(self, payload, request_id="request-test"):
        response = Mock()
        response.headers = {"x-request-id": request_id}
        response.read.return_value = json.dumps(payload).encode("utf-8")
        response.__enter__ = Mock(return_value=response)
        response.__exit__ = Mock(return_value=False)
        return response

    @patch("listings.services.translation_provider_budget.finish_request")
    @patch("listings.services.translation_provider_budget.record_response")
    @patch("listings.services.translation_provider_budget.record_request_id")
    @patch("listings.services.translation_provider_budget.reserve_request", return_value="reservation")
    @patch("listings.services.ai_suggestions.urllib.request.urlopen")
    def test_reserves_and_reconciles_before_returning(self, urlopen, reserve, record_id, record, finish):
        parsed = {
            "choices": [{"finish_reason": "stop", "message": {"content": '{"translations": {}}'}}],
            "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
        }
        urlopen.return_value = self._response(parsed)
        payload = {"model": "gpt-4o-mini", "max_tokens": 8000, "messages": []}

        result, content = _request_completion("secret", "https://api.openai.com/v1/chat/completions", payload)

        self.assertEqual(result, parsed)
        self.assertEqual(content, '{"translations": {}}')
        reserve.assert_called_once_with("https://api.openai.com/v1/chat/completions", payload)
        record_id.assert_called_once_with("reservation", "request-test")
        record.assert_called_once_with("reservation", parsed)
        finish.assert_called_once_with("reservation", error=None, request_id="request-test")

    @patch("listings.services.translation_provider_budget.finish_request")
    @patch("listings.services.translation_provider_budget.reserve_request", return_value="reservation")
    @patch("listings.services.ai_suggestions.urllib.request.urlopen", side_effect=TimeoutError("provider timeout"))
    def test_retains_reservation_and_safe_timeout_classification(self, _urlopen, _reserve, finish):
        with self.assertRaises(ProviderTransportError) as raised:
            _request_completion("secret", "https://api.openai.com/v1/chat/completions", {
                "model": "gpt-4o-mini", "max_tokens": 8000, "messages": []
            })

        error = finish.call_args.kwargs["error"]
        self.assertEqual(raised.exception.diagnostic_code, "ConnectionTimeout")
        self.assertEqual(error.diagnostic_code, "ConnectionTimeout")
        self.assertEqual(finish.call_args.kwargs["request_id"], "")

    @patch("listings.services.translation_provider_budget.finish_request")
    @patch("listings.services.translation_provider_budget.reserve_request", return_value="reservation")
    @patch("listings.services.ai_suggestions.urllib.request.urlopen", side_effect=URLError(socket.gaierror(-2, "name resolution detail")))
    def test_dns_failure_is_classified_without_persisting_exception_text(self, _urlopen, _reserve, finish):
        with self.assertRaises(ProviderTransportError) as raised:
            _request_completion("secret", "https://api.openai.com/v1/chat/completions", {
                "model": "gpt-4o-mini", "max_tokens": 8000, "messages": []
            })

        error = finish.call_args.kwargs["error"]
        self.assertEqual(raised.exception.diagnostic_code, "DNSResolutionFailure")
        self.assertEqual(error.diagnostic_code, "DNSResolutionFailure")
        self.assertNotIn("name resolution detail", error.reason)

    def test_tls_proxy_and_interrupted_connections_have_safe_categories(self):
        class ProxyError(Exception):
            pass

        self.assertEqual(_transport_diagnostic(ssl.SSLError("certificate detail")), "TLSHandshakeFailure")
        self.assertEqual(_transport_diagnostic(URLError(ProxyError("proxy credential detail"))), "ProxyFailure")
        self.assertEqual(_transport_diagnostic(ConnectionResetError("peer detail")), "ConnectionInterrupted")
