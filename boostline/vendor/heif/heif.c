/* Turns a picture into a HEIF file. Part of Boostline; the work is done by libheif and kvazaar. */
#include <emscripten.h>
#include <stdlib.h>
#include <string.h>
#include <libheif/heif.h>
#include <libheif/heif_tiling.h>

static uint8_t *out;
static size_t out_size;
static char problem[200];

static struct heif_error keep(struct heif_context *c, const void *data, size_t size, void *user) {
  struct heif_error ok = {heif_error_Ok, heif_suberror_Unspecified, ""};
  free(out);
  out = malloc(size);
  if (!out) { ok.code = heif_error_Memory_allocation_error; return ok; }
  memcpy(out, data, size);
  out_size = size;
  return ok;
}
EMSCRIPTEN_KEEPALIVE uint8_t *result(void) { return out; }
EMSCRIPTEN_KEEPALIVE const char *reason(void) { return problem; }

/* `rgb` holds w * h * 3 bytes. Pictures wider or taller than `most` are stored as a grid of equal tiles, as phones do. Returns the file size, or 0. */
EMSCRIPTEN_KEEPALIVE int encode(const uint8_t *rgb, int w, int h, int quality, int cols, int rows) {
  struct heif_context *c = heif_context_alloc();
  struct heif_encoder *e = NULL;
  struct heif_image *tiles[64];
  struct heif_image_handle *handle = NULL;
  struct heif_encoding_options *o = heif_encoding_options_alloc();
  struct heif_color_profile_nclx *srgb = heif_nclx_color_profile_alloc();
  struct heif_error err = heif_context_get_encoder_for_format(c, heif_compression_HEVC, &e);
  int n = 0, tw = w / cols, th = h / rows;
  out_size = 0;
  problem[0] = 0;
  srgb->color_primaries = heif_color_primaries_ITU_R_BT_709_5;
  srgb->transfer_characteristics = heif_transfer_characteristic_IEC_61966_2_1;
  srgb->matrix_coefficients = heif_matrix_coefficients_ITU_R_BT_601_6;
  srgb->full_range_flag = 1;
  o->output_nclx_profile = srgb;
  o->color_conversion_options.preferred_chroma_downsampling_algorithm = heif_chroma_downsampling_average;
  if (!err.code) err = heif_encoder_set_lossy_quality(e, quality);
  for (int j = 0; j < rows && !err.code; j++)
    for (int i = 0; i < cols && !err.code; i++) {
      int stride;
      err = heif_image_create(tw, th, heif_colorspace_RGB, heif_chroma_interleaved_RGB, &tiles[n]);
      if (err.code) break;
      n++;
      err = heif_image_add_plane(tiles[n - 1], heif_channel_interleaved, tw, th, 8);
      if (err.code) break;
      uint8_t *p = heif_image_get_plane(tiles[n - 1], heif_channel_interleaved, &stride);
      for (int y = 0; y < th; y++) memcpy(p + (size_t)y * stride, rgb + ((size_t)(j * th + y) * w + i * tw) * 3, (size_t)tw * 3);
    }
  if (!err.code) err = n == 1 ? heif_context_encode_image(c, tiles[0], e, o, &handle) : heif_context_encode_grid(c, tiles, (uint16_t)rows, (uint16_t)cols, e, o, &handle);
  if (!err.code) {
    struct heif_writer writer = {1, keep};
    err = heif_context_write(c, &writer, NULL);
  }
  if (err.code) { strncpy(problem, err.message ? err.message : "unknown", sizeof problem - 1); out_size = 0; }
  while (n) heif_image_release(tiles[--n]);
  if (handle) heif_image_handle_release(handle);
  if (e) heif_encoder_release(e);
  heif_nclx_color_profile_free(srgb);
  heif_encoding_options_free(o);
  heif_context_free(c);
  return (int)out_size;
}
