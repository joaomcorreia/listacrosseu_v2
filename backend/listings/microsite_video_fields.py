import re
from urllib.parse import parse_qs, urlparse


def _youtube_video_id(value):
    """Accept supported YouTube watch/share/embed URLs; return only stable IDs."""
    raw = str(value or "").strip()
    if not raw or len(raw) > 2048:
        return ""
    try:
        parsed = urlparse(raw if "://" in raw else "https://" + raw)
    except ValueError:
        return ""
    host = (parsed.hostname or "").lower().rstrip(".")
    if parsed.scheme != "https" or host not in {"youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtu.be", "youtube-nocookie.com", "www.youtube-nocookie.com"}:
        return ""
    video_id = ""
    if host.endswith("youtu.be"):
        video_id = parsed.path.strip("/").split("/")[0]
    elif parsed.path == "/watch":
        video_id = parse_qs(parsed.query).get("v", [""])[0]
    else:
        parts = [part for part in parsed.path.split("/") if part]
        if len(parts) == 2 and parts[0] in {"embed", "shorts", "live", "v"}:
            video_id = parts[1]
    return video_id if re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id) else ""


def _normalize_microsite_videos(payload, existing):
    maximum_videos = 12
    raw_items = payload.get("microsite_videos", existing.get("microsite_videos", []))
    if not isinstance(raw_items, list):
        raise ValueError("Videos must be provided as a list.")
    if len(raw_items) > maximum_videos:
        raise ValueError("A MicroSite can contain up to 12 videos.")
    result, seen = [], set()
    for item in raw_items:
        if not isinstance(item, dict):
            raise ValueError("Each video must be a video record.")
        video_id = _youtube_video_id(item.get("url") or item.get("youtube_id"))
        identity = str(item.get("id") or "").strip()
        if not video_id:
            raise ValueError("Use a valid YouTube video URL.")
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", identity) or identity in seen:
            raise ValueError("Each video must have a unique valid identifier.")
        seen.add(identity)
        result.append({"id": identity, "youtube_id": video_id,
                       "url": f"https://www.youtube.com/watch?v={video_id}",
                       "title": str(item.get("title") or "").strip()[:160],
                       "original_title": str(item.get("original_title") or item.get("originalTitle") or "").strip()[:160],
                       "description": str(item.get("description") or "").strip()[:500]})
    featured = str(payload.get("microsite_featured_video_id", existing.get("microsite_featured_video_id", "")) or "")
    if featured not in seen:
        featured = result[0]["id"] if result else ""
    channel = str(payload.get("youtube_channel_url", existing.get("youtube_channel_url", "")) or "").strip()
    if channel:
        try:
            parsed = urlparse(channel if "://" in channel else "https://" + channel)
            host = (parsed.hostname or "").lower().rstrip(".")
            if parsed.scheme != "https" or host not in {"youtube.com", "www.youtube.com", "m.youtube.com"} or not re.fullmatch(r"/(?:@[A-Za-z0-9_.-]{1,100}|(?:channel|c|user)/[A-Za-z0-9_.-]{1,100})/?", parsed.path):
                raise ValueError("Use a valid YouTube channel URL.")
            else:
                channel = f"https://www.youtube.com{parsed.path.rstrip('/')}"
        except ValueError:
            raise ValueError("Use a valid YouTube channel URL.")
    return result, featured, channel
