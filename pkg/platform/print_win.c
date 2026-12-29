#define WIN32_LEAN_AND_MEAN
#define UNICODE
#define _UNICODE
#include <windows.h>
#include <commdlg.h>
#include <objbase.h>
#include <winspool.h>
#include <math.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <wchar.h>

extern HWND platform_win_own_foreground_hwnd(void);

static wchar_t *print_utf8_to_wide(const uint8_t *src, size_t len, size_t *out_wlen) {
    if (out_wlen) *out_wlen = 0;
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
    if (out_wlen) *out_wlen = (size_t)need;
    return buf;
}

static wchar_t *get_default_printer_name(void) {
    DWORD chars = 0;
    GetDefaultPrinterW(NULL, &chars);
    if (chars <= 1u) return NULL;
    wchar_t *wbuf = (wchar_t *)malloc((size_t)chars * sizeof(wchar_t));
    if (!wbuf) return NULL;
    if (!GetDefaultPrinterW(wbuf, &chars)) {
        free(wbuf);
        return NULL;
    }
    return wbuf;
}

static void apply_paper_and_copies(
    DEVMODEW *dm,
    int32_t is_roll,
    uint32_t width_mm,
    uint32_t height_mm,
    uint32_t copies
) {
    dm->dmFields |= DM_ORIENTATION | DM_COPIES;
    dm->dmOrientation = DMORIENT_PORTRAIT;
    dm->dmCopies = (short)(copies > 999u ? 999u : (copies < 1u ? 1u : copies));
    if (is_roll) {
        dm->dmFields |= DM_PAPERSIZE | DM_PAPERWIDTH | DM_PAPERLENGTH;
        dm->dmPaperSize = DMPAPER_USER;
        dm->dmPaperWidth = (short)(width_mm * 10u);
        dm->dmPaperLength = (short)(height_mm * 10u);
    } else {
        dm->dmFields |= DM_PAPERSIZE;
        dm->dmFields &= ~(DWORD)(DM_PAPERWIDTH | DM_PAPERLENGTH);
        dm->dmPaperSize = DMPAPER_A4;
    }
}

static DEVMODEW *build_printer_devmode(
    const wchar_t *pname,
    int32_t is_roll,
    uint32_t width_mm,
    uint32_t height_mm,
    uint32_t copies,
    size_t *out_size
) {
    if (out_size) *out_size = 0;
    HANDLE hPrinter = NULL;
    if (!OpenPrinterW((LPWSTR)pname, &hPrinter, NULL) || !hPrinter) return NULL;

    LONG needed = DocumentPropertiesW(NULL, hPrinter, (LPWSTR)pname, NULL, NULL, 0);
    if (needed < (LONG)sizeof(DEVMODEW)) {
        ClosePrinter(hPrinter);
        return NULL;
    }
    DEVMODEW *dm = (DEVMODEW *)calloc(1u, (size_t)needed);
    if (!dm) {
        ClosePrinter(hPrinter);
        return NULL;
    }
    if (DocumentPropertiesW(NULL, hPrinter, (LPWSTR)pname, dm, NULL, DM_OUT_BUFFER) != IDOK) {
        free(dm);
        ClosePrinter(hPrinter);
        return NULL;
    }
    apply_paper_and_copies(dm, is_roll, width_mm, height_mm, copies);
    (void)DocumentPropertiesW(NULL, hPrinter, (LPWSTR)pname, dm, dm, DM_IN_BUFFER | DM_OUT_BUFFER);
    ClosePrinter(hPrinter);
    if (out_size) *out_size = (size_t)needed;
    return dm;
}

typedef struct {
    const uint8_t *buf;
    size_t len;
    size_t pos;
} StreamReader;

static bool read_u8(StreamReader *r, uint8_t *out) {
    if (r->len - r->pos < 1u) return false;
    *out = r->buf[r->pos++];
    return true;
}

static bool read_u32(StreamReader *r, uint32_t *out) {
    if (r->len - r->pos < 4u) return false;
    uint32_t v = 0;
    memcpy(&v, r->buf + r->pos, 4u);
    r->pos += 4u;
    *out = v;
    return true;
}

static bool read_f64(StreamReader *r, double *out) {
    if (r->len - r->pos < 8u) return false;
    double v = 0.0;
    memcpy(&v, r->buf + r->pos, 8u);
    r->pos += 8u;
    *out = v;
    return true;
}

static int draw_document_gdi(HDC hdc, const uint8_t *stream, size_t stream_len) {
    int dpi_x = GetDeviceCaps(hdc, LOGPIXELSX);
    int dpi_y = GetDeviceCaps(hdc, LOGPIXELSY);
    if (dpi_x <= 0) dpi_x = 600;
    if (dpi_y <= 0) dpi_y = 600;
    int off_x = GetDeviceCaps(hdc, PHYSICALOFFSETX);
    int off_y = GetDeviceCaps(hdc, PHYSICALOFFSETY);

    StreamReader rd = { stream, stream_len, 0u };
    uint32_t page_count = 0;
    if (!read_u32(&rd, &page_count) || page_count == 0u) return -1;

    HFONT cached_font = NULL;
    LONG cached_height = 0;
    uint8_t cached_bold = 255u;

    int result = 0;
    for (uint32_t p = 0; p < page_count; p++) {
        double width_pt = 0.0, height_pt = 0.0;
        uint32_t op_count = 0;
        if (!read_f64(&rd, &width_pt) || !read_f64(&rd, &height_pt) || !read_u32(&rd, &op_count)) {
            result = -1;
            break;
        }
        (void)width_pt;
        (void)height_pt;

        if (StartPage(hdc) <= 0) {
            result = -1;
            break;
        }
        SetMapMode(hdc, MM_TEXT);
        SetBkMode(hdc, TRANSPARENT);
        SetTextAlign(hdc, TA_LEFT | TA_BASELINE);

        HGDIOBJ old_font = NULL;
        for (uint32_t i = 0; i < op_count; i++) {
            uint8_t tag = 0;
            if (!read_u8(&rd, &tag)) { result = -1; break; }

            if (tag == 1u) {
                double x_pt = 0.0, y_pt = 0.0, size_pt = 0.0;
                uint8_t bold = 0, muted = 0;
                uint32_t text_len = 0, adv_count = 0;
                if (!read_f64(&rd, &x_pt) || !read_f64(&rd, &y_pt) || !read_f64(&rd, &size_pt)
                    || !read_u8(&rd, &bold) || !read_u8(&rd, &muted)
                    || !read_u32(&rd, &text_len) || rd.len - rd.pos < (size_t)text_len) {
                    result = -1;
                    break;
                }
                const uint8_t *utf8 = rd.buf + rd.pos;
                rd.pos += (size_t)text_len;
                if (!read_u32(&rd, &adv_count) || rd.len - rd.pos < (size_t)adv_count * 4u) {
                    result = -1;
                    break;
                }
                const uint8_t *adv_bytes = rd.buf + rd.pos;
                rd.pos += (size_t)adv_count * 4u;

                if (text_len == 0u) continue;
                size_t wlen = 0;
                wchar_t *wtext = print_utf8_to_wide(utf8, (size_t)text_len, &wlen);
                if (!wtext || wlen == 0u) {
                    free(wtext);
                    continue;
                }

                LONG lf_height = -(LONG)lround(size_pt * (double)dpi_y / 72.0);
                if (lf_height == 0) lf_height = -1;
                if (!cached_font || cached_height != lf_height || cached_bold != bold) {
                    LOGFONTW lf;
                    memset(&lf, 0, sizeof(lf));
                    lf.lfHeight = lf_height;
                    lf.lfWeight = bold ? FW_BOLD : FW_NORMAL;
                    lf.lfCharSet = DEFAULT_CHARSET;
                    lf.lfOutPrecision = OUT_TT_PRECIS;
                    lf.lfQuality = ANTIALIASED_QUALITY;
                    wcscpy(lf.lfFaceName, L"Arial");
                    HFONT nf = CreateFontIndirectW(&lf);
                    if (nf) {
                        HGDIOBJ prev = SelectObject(hdc, nf);
                        if (!old_font) old_font = prev;
                        if (cached_font) DeleteObject(cached_font);
                        cached_font = nf;
                        cached_height = lf_height;
                        cached_bold = bold;
                    }
                } else if (!old_font) {
                    old_font = SelectObject(hdc, cached_font);
                }

                SetTextColor(hdc, muted ? RGB(102, 102, 102) : RGB(0, 0, 0));
                int px_x = (int)lround(x_pt * (double)dpi_x / 72.0) - off_x;
                int px_y = (int)lround(y_pt * (double)dpi_y / 72.0) - off_y;

                INT *dx = NULL;
                if (adv_count == (uint32_t)wlen) {
                    dx = (INT *)malloc(wlen * sizeof(INT));
                    if (dx) {
                        double acc = 0.0;
                        int prev_px = 0;
                        for (size_t k = 0; k < wlen; k++) {
                            float adv_pt = 0.0f;
                            memcpy(&adv_pt, adv_bytes + k * 4u, 4u);
                            acc += (double)adv_pt * (double)dpi_x / 72.0;
                            int next_px = (int)lround(acc);
                            dx[k] = next_px - prev_px;
                            prev_px = next_px;
                        }
                    }
                }
                ExtTextOutW(hdc, px_x, px_y, 0u, NULL, wtext, (UINT)wlen, dx);
                free(dx);
                free(wtext);
            } else if (tag == 2u) {
                double x1_pt = 0.0, y_pt = 0.0, x2_pt = 0.0;
                uint8_t dashed = 0, muted = 0;
                if (!read_f64(&rd, &x1_pt) || !read_f64(&rd, &y_pt) || !read_f64(&rd, &x2_pt)
                    || !read_u8(&rd, &dashed) || !read_u8(&rd, &muted)) {
                    result = -1;
                    break;
                }
                COLORREF col = muted ? RGB(184, 184, 184) : RGB(0, 0, 0);
                DWORD w_px = (DWORD)lround(0.6 * (double)dpi_y / 72.0);
                if (w_px < 1u) w_px = 1u;
                LOGBRUSH lb;
                lb.lbStyle = BS_SOLID;
                lb.lbColor = col;
                lb.lbHatch = 0;
                HPEN pen = NULL;
                if (dashed) {
                    DWORD dash[2];
                    dash[0] = (DWORD)lround(3.0 * (double)dpi_x / 72.0);
                    dash[1] = (DWORD)lround(2.0 * (double)dpi_x / 72.0);
                    if (dash[0] < 1u) dash[0] = 1u;
                    if (dash[1] < 1u) dash[1] = 1u;
                    pen = ExtCreatePen(PS_GEOMETRIC | PS_USERSTYLE | PS_ENDCAP_FLAT, w_px, &lb, 2u, dash);
                } else {
                    pen = ExtCreatePen(PS_GEOMETRIC | PS_SOLID | PS_ENDCAP_FLAT, w_px, &lb, 0u, NULL);
                }
                if (pen) {
                    HGDIOBJ old_pen = SelectObject(hdc, pen);
                    int px_x1 = (int)lround(x1_pt * (double)dpi_x / 72.0) - off_x;
                    int px_x2 = (int)lround(x2_pt * (double)dpi_x / 72.0) - off_x;
                    int px_y = (int)lround(y_pt * (double)dpi_y / 72.0) - off_y;
                    MoveToEx(hdc, px_x1, px_y, NULL);
                    LineTo(hdc, px_x2, px_y);
                    SelectObject(hdc, old_pen);
                    DeleteObject(pen);
                }
            } else {
                result = -1;
                break;
            }
        }
        if (old_font) SelectObject(hdc, old_font);
        if (result != 0) break;
        if (EndPage(hdc) <= 0) {
            result = -1;
            break;
        }
    }

    if (cached_font) DeleteObject(cached_font);
    return result;
}

int32_t platform_win_print_gdi(
    const uint8_t *printer, size_t printer_len,
    const uint8_t *output_file, size_t output_file_len,
    int32_t is_roll, uint32_t width_mm, uint32_t height_mm,
    uint32_t copies, int32_t show_dialog,
    const uint8_t *stream, size_t stream_len
) {
    if (!stream || stream_len < 4u) return -1;

    wchar_t *wprinter = (printer && printer_len > 0u) ? print_utf8_to_wide(printer, printer_len, NULL) : NULL;
    wchar_t *woutput = (output_file && output_file_len > 0u) ? print_utf8_to_wide(output_file, output_file_len, NULL) : NULL;

    HDC hdc = NULL;
    if (show_dialog) {
        PRINTDLGW pd;
        memset(&pd, 0, sizeof(pd));
        pd.lStructSize = sizeof(pd);
        pd.hwndOwner = platform_win_own_foreground_hwnd();
        pd.Flags = PD_RETURNDC | PD_USEDEVMODECOPIESANDCOLLATE | PD_NOSELECTION | PD_NOPAGENUMS;

        wchar_t *preset_name = wprinter ? wprinter : get_default_printer_name();
        size_t dm_size = 0;
        DEVMODEW *dm = preset_name ? build_printer_devmode(preset_name, is_roll, width_mm, height_mm, copies, &dm_size) : NULL;
        if (dm && dm_size >= sizeof(DEVMODEW)) {
            pd.hDevMode = GlobalAlloc(GHND, dm_size);
            if (pd.hDevMode) {
                void *dst = GlobalLock(pd.hDevMode);
                if (dst) {
                    memcpy(dst, dm, dm_size);
                    GlobalUnlock(pd.hDevMode);
                }
            }
            free(dm);
        } else {
            pd.hDevMode = GlobalAlloc(GHND, sizeof(DEVMODEW));
            if (pd.hDevMode) {
                DEVMODEW *dst = (DEVMODEW *)GlobalLock(pd.hDevMode);
                if (dst) {
                    dst->dmSize = sizeof(DEVMODEW);
                    apply_paper_and_copies(dst, is_roll, width_mm, height_mm, copies);
                    GlobalUnlock(pd.hDevMode);
                }
            }
        }
        if (preset_name && preset_name != wprinter) free(preset_name);

        HRESULT hr = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        bool need_uninit = SUCCEEDED(hr);
        BOOL ok = PrintDlgW(&pd);
        DWORD err = ok ? 0u : CommDlgExtendedError();
        if (need_uninit) CoUninitialize();

        if (pd.hDevMode) GlobalFree(pd.hDevMode);
        if (pd.hDevNames) GlobalFree(pd.hDevNames);
        if (!ok) {
            free(wprinter);
            free(woutput);
            return (err == 0u) ? 1 : -1;
        }
        hdc = pd.hDC;
    } else {
        wchar_t *pname = wprinter ? wprinter : get_default_printer_name();
        if (!pname) {
            free(wprinter);
            free(woutput);
            return -1;
        }
        size_t dm_size = 0;
        DEVMODEW *dm = build_printer_devmode(pname, is_roll, width_mm, height_mm, copies, &dm_size);
        hdc = CreateDCW(L"WINSPOOL", pname, NULL, dm);
        free(dm);
        if (pname != wprinter) free(pname);
    }

    free(wprinter);
    if (!hdc) {
        free(woutput);
        return -1;
    }

    DOCINFOW di;
    memset(&di, 0, sizeof(di));
    di.cbSize = sizeof(di);
    di.lpszDocName = L"Tabaaq Receipt";
    di.lpszOutput = woutput;

    if (StartDocW(hdc, &di) <= 0) {
        DeleteDC(hdc);
        free(woutput);
        return -1;
    }

    int rc = draw_document_gdi(hdc, stream, stream_len);
    if (rc != 0) {
        AbortDoc(hdc);
        DeleteDC(hdc);
        free(woutput);
        return -1;
    }

    if (EndDoc(hdc) <= 0) {
        AbortDoc(hdc);
        DeleteDC(hdc);
        free(woutput);
        return -1;
    }

    DeleteDC(hdc);
    free(woutput);
    return 0;
}
