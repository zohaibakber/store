import { OtpCode, WebCrypto, type OtpChallengeId } from "@store/auth";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Mac from "effect/crypto/Mac";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Base64Url from "effect/encoding/Base64Url";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { AuthCryptoError } from "./errors";

const textEncoder = new TextEncoder();

type Pepper = Redacted.Redacted<string>;
type Secret = Redacted.Redacted<string>;

const failed = (operation: string) =>
  Effect.mapError((cause: unknown) => new AuthCryptoError({ operation, cause }));

export class AuthCrypto extends Context.Service<AuthCrypto>()("@store/auth-worker/AuthCrypto", {
  make: Effect.gen(function* () {
    const random = yield* SecureRandom.SecureRandom;
    const digest = yield* Digest.Digest;
    const mac = yield* Mac.Mac;

    const sha256 = (value: string) =>
      digest.digest(Digest.sha256, textEncoder.encode(value)).pipe(Effect.map(Base64Url.encode));

    const hmacSha256 = (key: Mac.Key, message: string) =>
      mac.sign(key, textEncoder.encode(message)).pipe(Effect.map(Base64Url.encode));

    const randomToken = Effect.fn("AuthCrypto.randomToken")((bytes: number) =>
      Effect.map(random.randomBytes(bytes), Base64Url.encode),
    );

    return {
      randomId: random.uuidV4().pipe(Effect.withSpan("AuthCrypto.randomId")),
      randomToken,
      randomSecret: Effect.fn("AuthCrypto.randomSecret")((bytes: number) =>
        Effect.map(randomToken(bytes), Redacted.make),
      ),
      otpCode: random.intBetween(0, 1_000_000, { halfOpen: true }).pipe(
        Effect.map((value) => OtpCode.make(String(value).padStart(6, "0"))),
        Effect.withSpan("AuthCrypto.otpCode"),
      ),
      pkceChallenge: Effect.fn("AuthCrypto.pkceChallenge")((verifier: string) => sha256(verifier)),
      refreshHash: Effect.fn("AuthCrypto.refreshHash")((secret: Secret) =>
        sha256(`refresh:${Redacted.value(secret)}`),
      ),
      ephemeralKey: Effect.fn("AuthCrypto.ephemeralKey")(
        (pepper: Pepper) => Mac.key(Mac.hmacSha256, textEncoder.encode(Redacted.value(pepper))),
        failed("ephemeralKey"),
      ),
      recordKey: Effect.fn("AuthCrypto.recordKey")(
        (key: Mac.Key, kind: string, id: string) => hmacSha256(key, `record:${kind}:${id}`),
        failed("recordKey"),
      ),
      otpVerifier: Effect.fn("AuthCrypto.otpVerifier")(
        (key: Mac.Key, challengeId: OtpChallengeId, code: OtpCode) =>
          hmacSha256(key, `otp:${challengeId}:${code}`),
        failed("otpVerifier"),
      ),
      matches: (left: string, right: string) =>
        Mac.timingSafeEqual(textEncoder.encode(left), textEncoder.encode(right)),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make).pipe(Layer.provide(WebCrypto.layer));
}
