import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyCodexUiReplacements,
  codexUiRspackServiceTierHookReplacements,
  codexUiRspackServiceTierMapperModule
} from '../src/main/codexUiCapabilities'

// Hand-written fixtures retain the compiler's shared account predicate and
// per-render cache. The identity and mapper exports deliberately use new names.
const hook = `
  const account = load("identity"), tier = load("requirements")
  function supported(method) {
    return "chatgpt" === method || "personalAccessToken" === method || "amazonBedrock" === method
  }
  load.d(exports, {}, {
    useTier: function (options) {
      const host = options?.hostId ?? "local", identity = account.current(host)
      const method = identity?.authMethod
      let memo
      cache[2] !== method
        ? (memo = supported(method), cache[2] = method, cache[3] = memo)
        : memo = cache[3]
      const allowed = memo
      const {data: limits, isPending: pending} = query({hostId: host, authMethod: method})
      const loading = !!identity?.isLoading || allowed && pending
      let access
      cache[4] !== allowed || cache[5] !== loading || cache[6] !== limits
        ? (access = allowed && !loading && null != limits ? tier.map(limits) : null,
           cache[4] = allowed, cache[5] = loading, cache[6] = limits, cache[7] = access)
        : access = cache[7]
      return {serviceTierAccess: access, isLoading: loading}
    },
    supported
  })
`

const mapper = `
  function (input) {
    const flags = input.requirements?.featureRequirements
    const fast = flags?.fast_mode !== false
    return {
      fast,
      ultrafast: "supportsIndependentSpeedModes" in input && true === input.supportsIndependentSpeedModes
        ? flags?.ultrafast_mode !== false
        : fast && flags?.ultrafast_mode !== false
    }
  }
`
const modules = {
  requirements: `export const __webpack_modules__ = {
    requirements(module, exports, load) { load.d(exports, {}, {map: ${mapper}}) }
  }`
}

test('cached service-tier eligibility follows the current local host and identity', () => {
  assert.equal(codexUiRspackServiceTierMapperModule(hook), 'requirements')
  const edits = codexUiRspackServiceTierHookReplacements(hook, modules)
  assert.equal(edits.length, 4)
  const patched = applyCodexUiReplacements(hook, edits)
  const create = new Function('current', 'query', `
    const cache = [], exports = {}
    function load(key) { return key === "identity" ? {current} : {map: ${mapper}} }
    load.d = (target, getters, values) => Object.assign(target, values)
    ${patched}
    return exports
  `)
  let identity: {authMethod?: string | null; requiresAuth?: boolean; isLoading?: boolean} | undefined
  let data: {requirements: {featureRequirements: {fast_mode: boolean}}; supportsIndependentSpeedModes?: boolean} | undefined
  let isPending = true
  const {useTier, supported} = create(() => identity, () => ({data, isPending}))
  const read = (hostId = 'local') => useTier({hostId})
  const localFast = {fast: true, ultrafast: false}
  assert.equal(read().serviceTierAccess, null)
  identity = {authMethod: 'apikey'}
  assert.deepEqual(read(), {serviceTierAccess: localFast, isLoading: false})
  assert.equal(read('remote').serviceTierAccess, null)
  assert.deepEqual(read().serviceTierAccess, localFast)
  assert.equal(supported('apikey'), false, 'other callers of the shared predicate retain native results')
  isPending = false
  identity = {authMethod: 'chatgpt'}
  assert.equal(read('remote').serviceTierAccess, null, 'the access cache must not reuse the local fallback')
  identity = {authMethod: 'apikey'}
  assert.deepEqual(read().serviceTierAccess, localFast)
  isPending = true
  identity = {authMethod: null, requiresAuth: false}
  assert.deepEqual(read().serviceTierAccess, localFast)
  identity.requiresAuth = true
  assert.equal(read().serviceTierAccess, null)
  identity = {requiresAuth: false}
  assert.equal(read().serviceTierAccess, null)
  identity = {authMethod: 'apikey', isLoading: true}
  assert.deepEqual(read(), {serviceTierAccess: null, isLoading: true})
  identity.isLoading = false
  data = {requirements: {featureRequirements: {fast_mode: false}}}
  assert.deepEqual(read().serviceTierAccess, {fast: false, ultrafast: false})
  data = {...data, supportsIndependentSpeedModes: true}
  assert.deepEqual(read().serviceTierAccess, {fast: false, ultrafast: true})
  identity = {authMethod: 'chatgpt'}
  assert.deepEqual(read(), {serviceTierAccess: null, isLoading: true})
  isPending = false
  assert.deepEqual(read('remote').serviceTierAccess, {fast: false, ultrafast: true})
})

test('unverified query, identity, predicate, cache or mapper roles reject the whole speed edit', () => {
  const ambiguous = hook.replace('return {serviceTierAccess', 'tier.other(limits); return {serviceTierAccess')
  assert.equal(codexUiRspackServiceTierMapperModule(ambiguous), undefined)
  for (const changed of [
    ambiguous,
    hook.replace('account.current(host)', 'account.current("other")'),
    hook.replace('identity?.authMethod', 'unknown?.authMethod'),
    hook.replace('"amazonBedrock" === method', '"amazonBedrock" === method && enabled'),
    hook.replace('cache[3] = memo', 'cache[4] = memo'),
    hook.replace('cache[2] !== method', 'cache[2] !== host'),
    hook.replace('!loading &&', '!loading && otherCondition &&'),
    hook.replace('tier.map(limits)', 'tier.unrelated(limits)')
  ]) assert.throws(() => codexUiRspackServiceTierHookReplacements(changed, modules))
  const invalid = modules.requirements.replace('flags?.fast_mode !== false', 'true')
  assert.throws(() => codexUiRspackServiceTierHookReplacements(hook, {requirements: invalid}), /entitlement contract/)
})
