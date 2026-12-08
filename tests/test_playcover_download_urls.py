from src.adapters.playcover_json import _is_download_url


def test_ipa_url_with_query_token_is_downloadable():
    assert _is_download_url("https://cdn.example.com/app.ipa?token=abc")


def test_decrypt_day_dl2_endpoint_is_downloadable():
    assert _is_download_url("https://decrypt.day/app/id123/dl2/1.2.3?t=abc")


def test_non_ipa_archive_is_not_downloadable():
    assert not _is_download_url("https://cdn.example.com/app.zip")


def test_untrusted_dl2_path_is_not_accepted():
    assert not _is_download_url("https://example.com/app/dl2/1.2.3")
