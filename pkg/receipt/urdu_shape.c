#include <stdint.h>
#include <stddef.h>
#include <stdlib.h>
#include <ft2build.h>
#include FT_FREETYPE_H
#include <hb.h>
#include <hb-ft.h>

typedef struct {
    uint32_t gid;
    float dx;
    float dy;
    float adv;
} ReceiptGlyph;

typedef struct {
    FT_Library ft_lib;
    FT_Face face[2];
    hb_font_t *hb[2];
    int ready[2];
} ReceiptShaper;

static ReceiptShaper g_shaper = {0};

static int ensure_ft(void) {
    if (g_shaper.ft_lib) return 1;
    return FT_Init_FreeType(&g_shaper.ft_lib) == 0;
}

int32_t receipt_urdu_init_font(int32_t bold, const uint8_t *data, size_t len) {
    int slot = bold ? 1 : 0;
    if (!data || len == 0) return -1;
    if (!ensure_ft()) return -2;
    if (g_shaper.ready[slot]) return 0;

    uint8_t *copy = (uint8_t *)malloc(len);
    if (!copy) return -3;
    for (size_t i = 0; i < len; i++) copy[i] = data[i];

    FT_Face face = NULL;
    if (FT_New_Memory_Face(g_shaper.ft_lib, copy, (FT_Long)len, 0, &face) != 0) {
        free(copy);
        return -4;
    }
    FT_Set_Char_Size(face, 0, 64 * 64, 72, 72);
    hb_font_t *hb = hb_ft_font_create_referenced(face);
    if (!hb) {
        FT_Done_Face(face);
        free(copy);
        return -5;
    }
    hb_ft_font_set_load_flags(hb, FT_LOAD_NO_HINTING);
    g_shaper.face[slot] = face;
    g_shaper.hb[slot] = hb;
    g_shaper.ready[slot] = 1;
    return 0;
}

int32_t receipt_urdu_shape(
    int32_t bold,
    int32_t rtl,
    float size_pt,
    const uint8_t *utf8,
    size_t utf8_len,
    ReceiptGlyph *out_glyphs,
    size_t out_cap,
    size_t *out_count,
    float *out_width_pt
) {
    int slot = bold ? 1 : 0;
    if (!out_count || !out_width_pt) return -1;
    *out_count = 0;
    *out_width_pt = 0.0f;
    if (!utf8 || utf8_len == 0) return 0;
    if (!g_shaper.ready[slot]) return -2;

    hb_buffer_t *buf = hb_buffer_create();
    hb_buffer_set_direction(buf, rtl ? HB_DIRECTION_RTL : HB_DIRECTION_LTR);
    hb_buffer_set_script(buf, HB_SCRIPT_ARABIC);
    hb_buffer_set_language(buf, hb_language_from_string("ur", 2));
    hb_buffer_add_utf8(buf, (const char *)utf8, (int)utf8_len, 0, (int)utf8_len);

    hb_shape(g_shaper.hb[slot], buf, NULL, 0);

    unsigned int count = 0;
    hb_glyph_info_t *infos = hb_buffer_get_glyph_infos(buf, &count);
    hb_glyph_position_t *pos = hb_buffer_get_glyph_positions(buf, &count);

    float scale = size_pt / (64.0f * 64.0f);
    float total = 0.0f;
    for (unsigned int i = 0; i < count; i++) {
        float dx = (float)pos[i].x_offset * scale;
        float dy = (float)pos[i].y_offset * scale;
        float adv = (float)pos[i].x_advance * scale;
        total += adv;
        if (out_glyphs && i < out_cap) {
            out_glyphs[i].gid = infos[i].codepoint;
            out_glyphs[i].dx = dx;
            out_glyphs[i].dy = dy;
            out_glyphs[i].adv = adv;
        }
    }
    *out_count = (size_t)count;
    *out_width_pt = total;
    hb_buffer_destroy(buf);
    return 0;
}

int32_t receipt_urdu_metrics(
    int32_t bold,
    int32_t *out_units_per_em,
    int32_t *out_ascent,
    int32_t *out_descent
) {
    int slot = bold ? 1 : 0;
    if (!g_shaper.ready[slot] || !out_units_per_em || !out_ascent || !out_descent) return -1;
    FT_Face f = g_shaper.face[slot];
    *out_units_per_em = (int32_t)f->units_per_EM;
    *out_ascent = (int32_t)f->ascender;
    *out_descent = (int32_t)f->descender;
    return 0;
}
