/**
 * Amorri Gate 5 — Video Review V2 QA-only pure domain logic.
 * No database, HTTP, secrets, uploads, or production integrations.
 *
 * V1 persists whole-second `seconds` under videoReviews_v1.
 * V2 uses zero-based frameIndex and immutable trusted version metadata.
 */

const VERSION_ID = /^[A-Za-z0-9_-]{3,80}$/;
const ID_MAX = 128;
const MAX_FRAMES = 172800 * 120; // validation cap only, not a supported export setting
const isRecord = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const integer = x => Number.isSafeInteger(x);
const fail = code => ({ok: false, error: code});

function validateId(value) {
  return typeof value === 'string' && value.trim() === value &&
    value.length > 0 && value.length <= ID_MAX &&
    !/[\x00-\x1f\x7f/\\]/.test(value);
}

function goodRate(rate) {
  if (!isRecord(rate) || !integer(rate.numerator) || !integer(rate.denominator) ||
      rate.numerator <= 0 || rate.denominator <= 0) return false;
  // Bound supported rates to 1..120 FPS without loss-prone float comparisons.
  return rate.numerator >= rate.denominator &&
    rate.numerator <= rate.denominator * 120;
}

export function equalFrameRate(a, b) {
  if (!goodRate(a) || !goodRate(b)) return false;
  return BigInt(a.numerator) * BigInt(b.denominator) ===
    BigInt(b.numerator) * BigInt(a.denominator);
}

/** Trusted metadata must be obtained from an editor-controlled export registry.
 * Never accept it from a guest comment POST body.
 */
export function validateTrustedVideoVersion(meta) {
  if (!isRecord(meta)) return fail('REVIEW_VERSION_METADATA_INVALID');
  if (!validateId(meta.eventId) || !validateId(meta.productId) ||
      !validateId(meta.mediaId) || !VERSION_ID.test(meta.videoVersionId || '') ||
      !validateId(meta.sequenceId)) return fail('REVIEW_VERSION_METADATA_INVALID');
  if (!integer(meta.totalFrames) || meta.totalFrames < 1 || meta.totalFrames > MAX_FRAMES ||
      !goodRate(meta.previewFps) || !goodRate(meta.sequenceFps) ||
      !integer(meta.sequenceStartFrame) || meta.sequenceStartFrame < 0 ||
      meta.frameAligned !== true && meta.frameAligned !== false) {
    return fail('REVIEW_VERSION_METADATA_INVALID');
  }
  return {ok:true,value:meta};
}

/** Guest input deliberately has no event/product/media/fps/sequence identifiers. */
export function validateVideoReviewV2(input, trustedMeta) {
  const verified = validateTrustedVideoVersion(trustedMeta);
  if (!verified.ok) return verified;
  if (!isRecord(input)) return fail('REVIEW_BODY_INVALID');
  const allowed = new Set(['videoVersionId','frameIndex','name','text']);
  if (Object.keys(input).some(k => !allowed.has(k))) return fail('REVIEW_BODY_UNEXPECTED_FIELD');
  if (input.videoVersionId !== trustedMeta.videoVersionId) return fail('REVIEW_VERSION_MISMATCH');
  if (!integer(input.frameIndex) || input.frameIndex < 0 ||
      input.frameIndex >= trustedMeta.totalFrames) return fail('REVIEW_FRAME_OUT_OF_RANGE');
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const text = typeof input.text === 'string' ? input.text.trim() : '';
  if (!name || name.length > 60 || !text || text.length > 2000) return fail('REVIEW_TEXT_INVALID');
  return {ok:true,value:{
    videoVersionId: trustedMeta.videoVersionId,
    frameIndex:input.frameIndex, name, text,
    // Anchors are selected from trusted metadata on the server, not client input.
    eventId:trustedMeta.eventId,productId:trustedMeta.productId,mediaId:trustedMeta.mediaId
  }};
}

/**
 * Only exact frame-aligned exports map 1:1 to the Premiere sequence.
 * Resampling (e.g. 23.976 review from 29.97 sequence) is explicitly blocked.
 * Current sequence ID must be read from Premiere, not the comment payload.
 */
export function resolvePremiereFrame(review, trustedMeta, currentSequenceId) {
  const verified = validateTrustedVideoVersion(trustedMeta);
  if (!verified.ok) return verified;
  if (!isRecord(review) || review.videoVersionId !== trustedMeta.videoVersionId ||
      !integer(review.frameIndex) || review.frameIndex < 0 ||
      review.frameIndex >= trustedMeta.totalFrames) return fail('REVIEW_FRAME_INVALID');
  if (currentSequenceId !== trustedMeta.sequenceId) return fail('REVIEW_SEQUENCE_MISMATCH');
  if (!equalFrameRate(trustedMeta.previewFps, trustedMeta.sequenceFps)) return fail('REVIEW_FPS_MISMATCH');
  if (trustedMeta.frameAligned !== true) return fail('REVIEW_FRAME_ALIGNMENT_UNVERIFIED');
  const timelineFrame = trustedMeta.sequenceStartFrame + review.frameIndex;
  if (!integer(timelineFrame)) return fail('REVIEW_TIMELINE_OVERFLOW');
  return {ok:true,value:{sequenceId:trustedMeta.sequenceId,timelineFrame}};
}

/** For display only, not for seeking or identifying frames. */
export function frameToSecondsApprox(frameIndex, rate) {
  if (!integer(frameIndex) || frameIndex < 0 || !goodRate(rate)) return fail('REVIEW_TIME_INVALID');
  return {ok:true,value:frameIndex * rate.denominator / rate.numerator};
}

/** Exact V1 reviewKey algorithm for ID grouping, but in a NEW namespace. */
function v1CompatibleKey(s) {
  return 'k' + Array.from(s).map(c => c.codePointAt(0).toString(16)).join('_');
}
export function videoReviewV2Path(trustedMeta) {
  const verified = validateTrustedVideoVersion(trustedMeta);
  if (!verified.ok) return verified;
  const {eventId,productId,mediaId,videoVersionId} = trustedMeta;
  return {ok:true,value:`videoReviews_v2/${v1CompatibleKey(eventId)}/${v1CompatibleKey(`${productId}::${mediaId}`)}/${v1CompatibleKey(videoVersionId)}`};
}
