#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <dpapi.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>

int32_t remote_dpapi_protect(
    const uint8_t *plain,
    size_t plain_len,
    uint8_t *out,
    size_t out_cap,
    size_t *out_len
) {
    if (!out_len) return -1;
    *out_len = 0;
    if ((!plain && plain_len > 0) || plain_len > 0x7FFFFFFFu) return -1;

    DATA_BLOB in_blob;
    in_blob.cbData = (DWORD)plain_len;
    in_blob.pbData = (BYTE *)plain;

    DATA_BLOB out_blob;
    out_blob.cbData = 0;
    out_blob.pbData = NULL;

    if (!CryptProtectData(&in_blob, NULL, NULL, NULL, NULL, CRYPTPROTECT_UI_FORBIDDEN, &out_blob)) {
        return -1;
    }

    *out_len = (size_t)out_blob.cbData;
    if (!out || out_cap < (size_t)out_blob.cbData) {
        LocalFree(out_blob.pbData);
        return -2;
    }
    if (out_blob.cbData > 0) {
        memcpy(out, out_blob.pbData, (size_t)out_blob.cbData);
    }
    LocalFree(out_blob.pbData);
    return 0;
}

int32_t remote_dpapi_unprotect(
    const uint8_t *cipher,
    size_t cipher_len,
    uint8_t *out,
    size_t out_cap,
    size_t *out_len
) {
    if (!out_len) return -1;
    *out_len = 0;
    if (!cipher || cipher_len == 0 || cipher_len > 0x7FFFFFFFu) return -1;

    DATA_BLOB in_blob;
    in_blob.cbData = (DWORD)cipher_len;
    in_blob.pbData = (BYTE *)cipher;

    DATA_BLOB out_blob;
    out_blob.cbData = 0;
    out_blob.pbData = NULL;

    if (!CryptUnprotectData(&in_blob, NULL, NULL, NULL, NULL, CRYPTPROTECT_UI_FORBIDDEN, &out_blob)) {
        return -1;
    }

    *out_len = (size_t)out_blob.cbData;
    if (!out || out_cap < (size_t)out_blob.cbData) {
        SecureZeroMemory(out_blob.pbData, (size_t)out_blob.cbData);
        LocalFree(out_blob.pbData);
        return -2;
    }
    if (out_blob.cbData > 0) {
        memcpy(out, out_blob.pbData, (size_t)out_blob.cbData);
    }
    SecureZeroMemory(out_blob.pbData, (size_t)out_blob.cbData);
    LocalFree(out_blob.pbData);
    return 0;
}
