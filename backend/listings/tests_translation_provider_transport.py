import json
from io import BytesIO
import socket
import ssl
from urllib.error import HTTPError, URLError
from unittest.mock import Mock, patch

from django.test import SimpleTestCase

from listings.services.ai_suggestions import (
    ProviderTransportError,
    _request_completion,
    _transport_diagnostic,
    sanitize_provider_error_message,
)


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

    @patch("listings.services.translation_provider_budget.finish_request")
    @patch("listings.services.translation_provider_budget.record_request_id")
    @patch("listings.services.translation_provider_budget.reserve_request", return_value="reservation")
    @patch("listings.services.ai_suggestions.urllib.request.urlopen")
    def test_http_400_captures_sanitized_provider_details_and_request_id(
        self, urlopen, reserve, record_id, finish
    ):
        body = {
            "error": {
                "message": "Invalid schema for response_format; bearer sk-test-secret-123456 and owner@example.test",
                "type": "invalid_request_error",
                "param": "response_format",
                "code": "invalid_json_schema",
            }
        }
        urlopen.side_effect = HTTPError(
            "https://api.openai.com/v1/chat/completions",
            400,
            "Bad Request",
            {"x-request-id": "req_test-400_01"},
            BytesIO(json.dumps(body).encode("utf-8")),
        )

        with self.assertRaises(HTTPError) as raised:
            _request_completion("synthetic-test-key", "https://api.openai.com/v1/chat/completions", {
                "model": "gpt-4o-mini", "response_format": {"type": "json_schema"}, "messages": []
            })

        exc = raised.exception
        self.assertEqual(exc.provider_error_code, "invalid_json_schema")
        self.assertEqual(exc.diagnostic_code, "invalid_json_schema")
        self.assertEqual(exc.diagnostic_message,
                         "Invalid schema for response_format; Bearer [redacted] and [redacted email]")
        self.assertEqual(exc.provider_request_id, "req_test-400_01")
        record_id.assert_called_once_with("reservation", "req_test-400_01")
        finish.assert_called_once_with("reservation", error=exc, request_id="req_test-400_01")
        reserve.assert_called_once()

    def test_provider_error_message_sanitizer_bounds_and_redacts_secrets(self):
        message = sanitize_provider_error_message("Token sk-test-secret-123456; bearer abcdefghijk; owner@example.test\n" + "x" * 900)
        self.assertNotIn("sk-test-secret-123456", message)
        self.assertNotIn("abcdefghijk", message)
        self.assertNotIn("owner@example.test", message)
        self.assertLessEqual(len(message), 500)
