#define WIN32_LEAN_AND_MEAN
#define UNICODE
#define _UNICODE
#include <windows.h>
#include <stdint.h>

int32_t kit_win_apps_dark_mode(void) {
    DWORD val = 1u;
    DWORD size = sizeof(val);
    LSTATUS st = RegGetValueW(
        HKEY_CURRENT_USER,
        L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
        L"AppsUseLightTheme",
        RRF_RT_REG_DWORD,
        NULL,
        &val,
        &size
    );
    if (st != ERROR_SUCCESS) return 0;
    return (val == 0u) ? 1 : 0;
}
