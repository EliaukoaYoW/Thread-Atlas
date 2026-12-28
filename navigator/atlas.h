#pragma once
#include <stdint.h>
// All calls for a session belong to one UI thread. Strings are borrowed
// NUL-terminated ASCII. Times use monotonic ms, except unix_seconds.
// Verify the envelope before atlas_start. A zero epoch rejects a request.
typedef struct { uint32_t kind; uint32_t index; } AtlasDecision;
enum { AT_WAIT, AT_RAIL, AT_REVEAL, AT_UP, AT_DOWN, AT_BOUNDARY, AT_ARRIVED,
       AT_UNVERIFIED, AT_STALLED, AT_AMBIGUOUS, AT_CANCELLED, AT_TIMEOUT };
uint64_t atlas_start(const char *wire, uint64_t unix_seconds, uint64_t now);
void atlas_cancel(uint64_t epoch);
// Rows: q|a,whole,prefix or -,visible 0|1,y. One row per line.
// Rail button numbers are one-based, other indices are zero-based.
AtlasDecision atlas_step(uint64_t epoch, uint64_t now, const char *rows, uint32_t buttons);
