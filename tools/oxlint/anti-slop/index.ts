import { eslintCompatPlugin } from "vite-plus/lint/plugins";

import { noChainedTypeAssertionsRule } from "./rules/no-chained-type-assertions.ts";
import { noCommentsRule } from "./rules/no-comments.ts";
import { noConditionalEmptyObjectSpreadRule } from "./rules/no-conditional-empty-object-spread.ts";
import { noKnownValueWideningRule } from "./rules/no-known-value-widening.ts";
import { noObjectParametersRule } from "./rules/no-object-parameters.ts";
import { noRuntimeTypeofRule } from "./rules/no-runtime-typeof.ts";
import { noSchemaPrimitiveIsRule } from "./rules/no-schema-primitive-is.ts";
import { noForbiddenTermInSymbolNamesRule } from "./rules/no-shape-in-symbol-names.ts";
import { noUnknownParametersRule } from "./rules/no-unknown-parameters.ts";
import { noUnknownReturnsRule } from "./rules/no-unknown-returns.ts";
import { noUnknownTypeAliasesRule } from "./rules/no-unknown-type-aliases.ts";
import { noUnsafeDictionaryTypeRule } from "./rules/no-unsafe-dictionary-type.ts";
import { noWidenThenAssertRule } from "./rules/no-widen-then-assert.ts";
import { requireSafetyCommentForTypeAssertionRule } from "./rules/require-safety-comment-for-type-assertion.ts";
import { noAbsorbingDefaultOnTagRule } from "./rules/no-absorbing-default-on-tag.ts";
import { noDateNowInEffectRule } from "./rules/no-date-now-in-effect.ts";
import { noEffectGenWrapperRule } from "./rules/no-effect-gen-wrapper.ts";
import { noEffectRunOutsideEdgeRule } from "./rules/no-effect-run-outside-edge.ts";
import { noErrorMessageFromCauseRule } from "./rules/no-error-message-from-cause.ts";
import { noGlobalCryptoRule } from "./rules/no-global-crypto.ts";
import { noHostPolicyCallInComponentRule } from "./rules/no-host-policy-call-in-component.ts";
import { noInlineSchemaCompileRule } from "./rules/no-inline-schema-compile.ts";
import { noOffScaleClassesRule } from "./rules/no-off-scale-classes.ts";
import { noNodeFsInEffectRule } from "./rules/no-node-fs-in-effect.ts";
import { noPlainErrorInEffectRule } from "./rules/no-plain-error-in-effect.ts";
import { noPollingLoopInTestsRule } from "./rules/no-polling-loop-in-tests.ts";
import { noRealTimeWaitInTestsRule } from "./rules/no-real-time-wait-in-tests.ts";
import { noRpcClientOutsideAdapterRule } from "./rules/no-rpc-client-outside-adapter.ts";
import { noTestTimeoutOrUnreasonedSkipRule } from "./rules/no-test-timeout-or-unreasoned-skip.ts";
import { noUnboundedRetryRule } from "./rules/no-unbounded-retry.ts";
import { noYieldEffectFailRule } from "./rules/no-yield-effect-fail.ts";
import { preferRedactedConfigRule } from "./rules/prefer-redacted-config.ts";
import { preferTaggedStructRule } from "./rules/prefer-tagged-struct.ts";
import { requireSuppressionReasonRule } from "./rules/require-suppression-reason.ts";
import { serviceIdShapeRule } from "./rules/service-id-shape.ts";
import { taggedErrorTagMatchesClassRule } from "./rules/tagged-error-tag-matches-class.ts";

/** Generic Oxlint rules that reject low-evidence and low-signal implementation patterns. */
const antiSlopPlugin = eslintCompatPlugin({
	meta: { name: "anti-slop" },
	rules: {
		"no-chained-type-assertions": noChainedTypeAssertionsRule,
		"no-comments": noCommentsRule,
		"no-conditional-empty-object-spread": noConditionalEmptyObjectSpreadRule,
		"no-known-value-widening": noKnownValueWideningRule,
		"no-object-parameters": noObjectParametersRule,
		"no-runtime-typeof": noRuntimeTypeofRule,
		"no-schema-primitive-is": noSchemaPrimitiveIsRule,
		"no-unsafe-dictionary-type": noUnsafeDictionaryTypeRule,
		"no-shape-in-symbol-names": noForbiddenTermInSymbolNamesRule,
		"no-unknown-parameters": noUnknownParametersRule,
		"no-unknown-returns": noUnknownReturnsRule,
		"no-unknown-type-aliases": noUnknownTypeAliasesRule,
		"no-widen-then-assert": noWidenThenAssertRule,
		"require-safety-comment-for-type-assertion": requireSafetyCommentForTypeAssertionRule,
		"no-absorbing-default-on-tag": noAbsorbingDefaultOnTagRule,
		"no-date-now-in-effect": noDateNowInEffectRule,
		"no-effect-gen-wrapper": noEffectGenWrapperRule,
		"no-effect-run-outside-edge": noEffectRunOutsideEdgeRule,
		"no-error-message-from-cause": noErrorMessageFromCauseRule,
		"no-global-crypto": noGlobalCryptoRule,
		"no-host-policy-call-in-component": noHostPolicyCallInComponentRule,
		"no-inline-schema-compile": noInlineSchemaCompileRule,
		"no-node-fs-in-effect": noNodeFsInEffectRule,
		"no-off-scale-classes": noOffScaleClassesRule,
		"no-plain-error-in-effect": noPlainErrorInEffectRule,
		"no-polling-loop-in-tests": noPollingLoopInTestsRule,
		"no-real-time-wait-in-tests": noRealTimeWaitInTestsRule,
		"no-rpc-client-outside-adapter": noRpcClientOutsideAdapterRule,
		"no-test-timeout-or-unreasoned-skip": noTestTimeoutOrUnreasonedSkipRule,
		"no-unbounded-retry": noUnboundedRetryRule,
		"no-yield-effect-fail": noYieldEffectFailRule,
		"prefer-redacted-config": preferRedactedConfigRule,
		"prefer-tagged-struct": preferTaggedStructRule,
		"require-suppression-reason": requireSuppressionReasonRule,
		"service-id-shape": serviceIdShapeRule,
		"tagged-error-tag-matches-class": taggedErrorTagMatchesClassRule,
	},
});

export default antiSlopPlugin;
