#define WIN32_LEAN_AND_MEAN
#define UNICODE
#define _UNICODE
#include <windows.h>
#include <commdlg.h>
#include <shellapi.h>
#include <winspool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <wchar.h>

static wchar_t *utf8_to_wide(const uint8_t *src, size_t len) {
    if (!src || len == 0) return NULL;
    if (len > 0x7FFFFFFFu) return NULL;
    int need = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, (const char *)src, (int)len, NULL, 0);
    if (need <= 0) return NULL;
    wchar_t *buf = (wchar_t *)malloc(((size_t)need + 1u) * sizeof(wchar_t));
    if (!buf) return NULL;
    if (MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, (const char *)src, (int)len, buf, need) != need) {
        free(buf);
        return NULL;
    }
    buf[need] = L'\0';
    return buf;
}

static int32_t wide_to_utf8_out(const wchar_t *wstr, uint8_t *out, size_t out_cap, size_t *out_len) {
    if (!out_len) return -1;
    *out_len = 0;
    if (!wstr || wstr[0] == L'\0') return 0;
    int need = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, wstr, -1, NULL, 0, NULL, NULL);
    if (need <= 1) return -1;
    size_t bytes = (size_t)(need - 1);
    *out_len = bytes;
    if (!out || out_cap < bytes) return -2;
    int got = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, wstr, -1, (char *)out, (int)out_cap, NULL, NULL);
    if (got <= 0) return -1;
    return 1;
}

static wchar_t *build_filter_wide(const uint8_t *ext, size_t ext_len) {
    if (!ext || ext_len == 0) return NULL;
    wchar_t *wext = utf8_to_wide(ext, ext_len);
    if (!wext) return NULL;
    size_t elen = wcslen(wext);
    // Pattern: "*.<ext>\0*.<ext>\0All files (*.*)\0*.*\0\0"
    const wchar_t *all = L"All files (*.*)\0*.*\0";
    size_t all_len = 20; // trailing double-NUL terminator comes from +1 in calloc
    size_t total = (2 + elen + 1) + (2 + elen + 1) + all_len + 1;
    wchar_t *flt = (wchar_t *)calloc(total, sizeof(wchar_t));
    if (!flt) {
        free(wext);
        return NULL;
    }
    wchar_t *p = flt;
    *p++ = L'*'; *p++ = L'.';
    memcpy(p, wext, elen * sizeof(wchar_t)); p += elen; *p++ = L'\0';
    *p++ = L'*'; *p++ = L'.';
    memcpy(p, wext, elen * sizeof(wchar_t)); p += elen; *p++ = L'\0';
    memcpy(p, all, all_len * sizeof(wchar_t));
    free(wext);
    return flt;
}

int32_t platform_win_open_url(const uint8_t *url, size_t len) {
    wchar_t *wurl = utf8_to_wide(url, len);
    if (!wurl) return -1;
    HINSTANCE res = ShellExecuteW(NULL, L"open", wurl, NULL, NULL, SW_SHOWNORMAL);
    free(wurl);
    return ((INT_PTR)res > 32) ? 0 : -1;
}

int32_t platform_win_open_file(
    const uint8_t *title, size_t title_len,
    const uint8_t *dir, size_t dir_len,
    const uint8_t *ext, size_t ext_len,
    uint8_t *out, size_t out_cap, size_t *out_len
) {
    if (!out_len) return -1;
    *out_len = 0;
    wchar_t *wtitle = utf8_to_wide(title, title_len);
    wchar_t *wdir = utf8_to_wide(dir, dir_len);
    wchar_t *wflt = build_filter_wide(ext, ext_len);
    wchar_t file_buf[4096];
    file_buf[0] = L'\0';

    OPENFILENAMEW ofn;
    memset(&ofn, 0, sizeof(ofn));
    ofn.lStructSize = sizeof(ofn);
    ofn.lpstrFile = file_buf;
    ofn.nMaxFile = (DWORD)(sizeof(file_buf) / sizeof(file_buf[0]));
    ofn.lpstrTitle = wtitle;
    ofn.lpstrInitialDir = wdir;
    ofn.lpstrFilter = wflt;
    ofn.nFilterIndex = wflt ? 1u : 0u;
    ofn.Flags = OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR;

    BOOL ok = GetOpenFileNameW(&ofn);
    DWORD err = ok ? 0u : CommDlgExtendedError();
    free(wtitle);
    free(wdir);
    free(wflt);
    if (!ok) return (err == 0u) ? 0 : -1;
    return wide_to_utf8_out(file_buf, out, out_cap, out_len);
}

int32_t platform_win_save_file(
    const uint8_t *title, size_t title_len,
    const uint8_t *dir, size_t dir_len,
    const uint8_t *name, size_t name_len,
    const uint8_t *ext, size_t ext_len,
    uint8_t *out, size_t out_cap, size_t *out_len
) {
    if (!out_len) return -1;
    *out_len = 0;
    wchar_t *wtitle = utf8_to_wide(title, title_len);
    wchar_t *wdir = utf8_to_wide(dir, dir_len);
    wchar_t *wname = utf8_to_wide(name, name_len);
    wchar_t *wext = utf8_to_wide(ext, ext_len);
    wchar_t *wflt = build_filter_wide(ext, ext_len);
    wchar_t file_buf[4096];
    file_buf[0] = L'\0';
    if (wname) {
        size_t nlen = wcslen(wname);
        if (nlen >= sizeof(file_buf) / sizeof(file_buf[0])) {
            nlen = (sizeof(file_buf) / sizeof(file_buf[0])) - 1u;
        }
        memcpy(file_buf, wname, nlen * sizeof(wchar_t));
        file_buf[nlen] = L'\0';
    }

    OPENFILENAMEW ofn;
    memset(&ofn, 0, sizeof(ofn));
    ofn.lStructSize = sizeof(ofn);
    ofn.lpstrFile = file_buf;
    ofn.nMaxFile = (DWORD)(sizeof(file_buf) / sizeof(file_buf[0]));
    ofn.lpstrTitle = wtitle;
    ofn.lpstrInitialDir = wdir;
    ofn.lpstrFilter = wflt;
    ofn.lpstrDefExt = wext;
    ofn.nFilterIndex = wflt ? 1u : 0u;
    ofn.Flags = OFN_OVERWRITEPROMPT | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR;

    BOOL ok = GetSaveFileNameW(&ofn);
    DWORD err = ok ? 0u : CommDlgExtendedError();
    free(wtitle);
    free(wdir);
    free(wname);
    free(wext);
    free(wflt);
    if (!ok) return (err == 0u) ? 0 : -1;
    return wide_to_utf8_out(file_buf, out, out_cap, out_len);
}

int32_t platform_win_list_printers(uint8_t *out, size_t out_cap, size_t *out_len) {
    if (!out_len) return -1;
    *out_len = 0;
    DWORD needed = 0, returned = 0;
    DWORD flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS;
    EnumPrintersW(flags, NULL, 2u, NULL, 0u, &needed, &returned);
    if (needed == 0u) return 0;

    BYTE *buf = (BYTE *)malloc((size_t)needed);
    if (!buf) return -1;
    if (!EnumPrintersW(flags, NULL, 2u, buf, needed, &needed, &returned)) {
        free(buf);
        return -1;
    }

    PRINTER_INFO_2W *infos = (PRINTER_INFO_2W *)buf;
    size_t pos = 0;
    int overflow = 0;
    for (DWORD i = 0; i < returned; i++) {
        const wchar_t *pname = infos[i].pPrinterName;
        if (!pname || pname[0] == L'\0') continue;
        int n = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, pname, -1, NULL, 0, NULL, NULL);
        if (n <= 1) continue;
        size_t bytes = (size_t)(n - 1);
        size_t sep = (pos > 0) ? 1u : 0u;
        if (out && !overflow && pos + sep + bytes <= out_cap) {
            if (sep) out[pos] = (uint8_t)'\n';
            WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, pname, -1, (char *)(out + pos + sep), (int)(out_cap - pos - sep), NULL, NULL);
        } else {
            overflow = 1;
        }
        pos += sep + bytes;
    }
    free(buf);
    *out_len = pos;
    return overflow ? -2 : 0;
}

int32_t platform_win_default_printer(uint8_t *out, size_t out_cap, size_t *out_len) {
    if (!out_len) return -1;
    *out_len = 0;
    DWORD chars = 0;
    GetDefaultPrinterW(NULL, &chars);
    if (chars <= 1u) return 0;
    wchar_t *wbuf = (wchar_t *)malloc((size_t)chars * sizeof(wchar_t));
    if (!wbuf) return -1;
    BOOL ok = GetDefaultPrinterW(wbuf, &chars);
    if (!ok) {
        free(wbuf);
        return 0;
    }
    int32_t rc = wide_to_utf8_out(wbuf, out, out_cap, out_len);
    free(wbuf);
    return rc;
}
