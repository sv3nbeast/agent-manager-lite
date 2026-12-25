// Capability-based renderer compatibility for manager-owned desktop instances.
// Exact historical profiles remain as regression-tested compatibility paths.
// The installed application, credentials and Codex configuration are read-only.
import {createHash,randomUUID} from 'node:crypto'
import * as nodeFS from 'node:fs'
import {createRequire} from 'node:module'
import {dirname,join,isAbsolute,relative,sep} from 'node:path'
import {parse as parseScript} from 'acorn'
import {codexDesktopAppProtocolCount,codexDesktopStartupImports} from './codexDesktopResources'
import {codexForkPlacementContract,codexForkPlacementReplacements} from './codexForkCompatibility'
import {applyCodexUiReplacements,codexUiAccessMapperImportPaths,codexUiDynamicImports,codexUiFeatures,codexUiLocaleProviderSupported,codexUiRspackHasServiceTierConsumer,codexUiRspackLocaleReplacements,codexUiRspackMapperModule,codexUiRspackModules,codexUiRspackServiceTierHookReplacements,codexUiRspackServiceTierMapperModule,codexUiRspackUltraCatalogueReplacements,codexUiRspackUltraGateReplacements,codexUiRspackUltraSelection,codexUiStaticImports,detectCodexUiCapabilities,type CodexUiFeature,type CodexUiFeatureSupports,type CodexUiReplacement} from './codexUiCapabilities'

const rawFS:typeof nodeFS=process.versions.electron?createRequire(join(dirname(process.execPath),'cml-runtime.cjs'))('original-fs'):nodeFS
export type CodexSpeedMenuEnhancements='speed'|'locale'|'speed-locale'
type CodexSpeedReplacement=CodexUiReplacement
type CodexReleaseProfile={
  id:string
  version:string
  injection:'preload'|'cdp'
  asset:string
  url:string
  source:string
  patched:Record<CodexSpeedMenuEnhancements,string>
  earlyBootstrap:string
  bootstrap:string
  appProtocol?:{asset:string;source:string;requirement:string}
  fuseWireSha256?:string
  speedReplacements:readonly CodexSpeedReplacement[]
  ultraReplacements?:readonly CodexSpeedReplacement[]
  localeReplacement?:CodexSpeedReplacement
  replacements?:readonly CodexSpeedReplacement[]
  separateLocaleResource?:{id:string;asset:string;url:string;source:string;sourceBody:string;replacements:readonly CodexSpeedReplacement[];patchedSha256:string}
  // rspack inlines the service-tier UI module into several chunks; only the
  // copy registered first at runtime executes, and which that is cannot be known
  // statically. Patch every copy so the live one is always covered.
  separateSpeedResources?:ReadonlyArray<{id:string;asset:string;url:string;source:string;sourceBody:string;replacements:readonly CodexSpeedReplacement[];patchedSha256:string}>
  separateUltraResources?:ReadonlyArray<{id:string;asset:string;url:string;source:string;sourceBody:string;replacements:readonly CodexSpeedReplacement[];patchedSha256:string}>
  forkResources?:ReadonlyArray<{id:string;asset:string;url:string;source:string;sourceBody:string;replacements:readonly CodexSpeedReplacement[];patchedSha256:string}>
}
const legacySpeedReplacements=[
  {begin:'function TRa(e){',end:'}var ERa;',before:'a=i?.authMethod===`chatgpt`,o=',after:'a=i?.authMethod===`chatgpt`||i?.authMethod===`apikey`||r===`local`&&i?.authMethod===null&&i?.requiresAuth===!1,o='},
  {begin:'function Yqt(e,{runtime:t,storage:n},r,i){',end:'function Xqt(){',before:'let[r,i]=await Promise.all([e.getAccount({priority:`critical`}),e.getAuthMethod({priority:`critical`}).catch(()=>null)]);return i!==`personalAccessToken`&&r.account?.type===`chatgpt`',after:'let[r,i]=await Promise.all([e.getAccount({priority:`critical`}),e.getAuthMethod({priority:`critical`}).catch(()=>void 0)]);return i!==`personalAccessToken`&&(r.account?.type===`chatgpt`||r.account?.type===`apiKey`||e.getHostId()===`local`&&i===null&&r.account===null&&r.requiresOpenaiAuth===!1)'},
  {begin:'async function Qdi(e,t){',end:'async function $di(',before:'if(n!==`chatgpt`)return!1;',after:'if(n!==`chatgpt`&&n!==`apikey`){if(n!==null||t!==`local`)return!1;let a;try{a=await ep(e,t).getAccount({priority:`critical`})}catch{return!1}if(a?.account!==null||a?.requiresOpenaiAuth!==!1)return!1;}'}
] as const
// Only the translation provider is adapted. All built-in language resolution,
// message loading and explicit selections stay in the official renderer.
const legacyLocaleReplacement={begin:'function Wal(e){',end:'function Gal(){}',before:'let c=s,l=o?.get(`locale_source`,`IDE`)',after:'let c=!0,l=a?.systemLocale?`SYSTEM`:`IDE`'} as const
const currentSpeedReplacements=[
  {begin:'function lai(e){',end:'}var uai;',before:'a=i?.authMethod===`chatgpt`||i?.authMethod===`personalAccessToken`,',after:'a=i?.authMethod===`chatgpt`||i?.authMethod===`personalAccessToken`||i?.authMethod===`apikey`||r===`local`&&i?.authMethod===null&&i?.requiresAuth===!1,'},
  {begin:'async function Z$i(e,t){',end:'async function Q$i(',before:'if(n!==`chatgpt`&&n!==`personalAccessToken`)return!1;',after:'if(n!==`chatgpt`&&n!==`personalAccessToken`&&n!==`apikey`){if(n!==null||t!==`local`)return!1;let a;try{a=await vf(e.get(yf,t)?.rpc.getAccount({priority:`critical`}))}catch{return!1}if(a?.account!==null||a?.requiresOpenaiAuth!==!1)return!1;}' }
] as const
// The current renderer keeps the ultra reasoning level behind two server
// feature gates. Manager-owned local providers already advertise this level
// in their model catalog, so the audited renderer must keep it selectable and
// persist it for the isolated instance.
const currentUltraReplacements=[
  {begin:'function cni(){',end:'function lni(e){',before:'sni=ds(W,({get:e})=>new Set([..._g(e,Rse.enabledReasoningEfforts),`persistent`]))',after:'sni=ds(W,({get:e})=>new Set([..._g(e,Rse.enabledReasoningEfforts),`persistent`,`ultra`]))'},
  {begin:'function Kti({',end:'function qti(',before:'let u=[],d=null,f=c.some(e=>e.supportedReasoningEfforts.some(({reasoningEffort:e})=>e===`max`)),p=o&&c.some(e=>e.supportedReasoningEfforts.some(({reasoningEffort:e})=>e===`ultra`));',after:'let u=[],d=null,f=c.some(e=>e.supportedReasoningEfforts.some(({reasoningEffort:e})=>e===`max`)),p=c.some(e=>e.supportedReasoningEfforts.some(({reasoningEffort:e})=>e===`ultra`));'},
  {begin:'function Kti({',end:'function qti(',before:'let e=o?r.supportedReasoningEfforts:r.supportedReasoningEfforts.filter(({reasoningEffort:e})=>e!==`ultra`),',after:'let e=r.supportedReasoningEfforts,'},
  {begin:'function qDn(e,t,n){',end:'function JDn(e,t){',before:'return n===`ultra`&&!e(j,`536305374`)?void 0:n',after:'return !1?void 0:n'},
  {begin:'function $Dn(e,t){',end:'function eOn(e,t){',before:'(t.thinkingEffort!==`ultra`||e.get(j,`536305374`))&&e.get(LDn).mutate',after:'(t.thinkingEffort!==`ultra`||!0)&&e.get(LDn).mutate'},
  {begin:'function $Dn(e,t){',end:'function eOn(e,t){',before:'let n=e.get(yA),r=t.thinkingEffort!==`ultra`||e.get(j,`536305374`),',after:'let n=e.get(yA),r=!0,'},
  {begin:'function eOn(e,t){',end:'var tOn,nOn,rOn,iOn;',before:'else if(!e.get(j,`536305374`)){',after:'else if(!1){'}
] as const
const currentLocaleReplacement={begin:'function gZs(e){',end:'function _Zs(){}',before:'let l=c,u=s?.get(`locale_source`,`IDE`)',after:'let l=!0,u=o?.systemLocale?`SYSTEM`:`IDE`'} as const
// 26.930.51102 keeps the locale provider in a wrapper component and moves
// the renderer body to `_Zs`.  Keep this marker separate from the audited
// 41038 profile so an upstream bundle reshuffle cannot silently broaden the
// patch target.
const currentWrappedLocaleReplacement={begin:'function _Zs(e){',end:'function vZs(){}',before:'let l=c,u=s?.get(`locale_source`,`IDE`)',after:'let l=!0,u=o?.systemLocale?`SYSTEM`:`IDE`'} as const
const releases:readonly CodexReleaseProfile[]=[
  {id:'26.915.31945',version:'26.915.31945',injection:'preload',asset:'webview/assets/app-initial-a498f911edeb.js',url:'app://-/assets/app-initial-a498f911edeb.js',source:'34a75db63c7137eb4caecdba1f36d631c10c7912487e532fd5e9dafb175bb9be',patched:{speed:'5d8a7434e2ce686bcf359ea16d7d889bc0df9ec4c513d0222992ff7d038807a8',locale:'f76d1b5e0f1ef29951cf301d1bf31f9155fbebd79e35fcb48c8a203ade2b8754','speed-locale':'a21d5bf01e4280636727813c12f77fa45d87cb555606712f9c4fb98b9ef06b30'},earlyBootstrap:'.vite/build/early-bootstrap.js',bootstrap:'.vite/build/bootstrap-DF0QwAxC.js',speedReplacements:legacySpeedReplacements,localeReplacement:legacyLocaleReplacement},
  {id:'26.930.41038',version:'26.930.41038',injection:'cdp',fuseWireSha256:'352dd1a2192c4570488ed05121a0a8d3f20db7de8862181b6d6cdde148996642',asset:'webview/assets/app-initial-f5551f754e43.js',url:'app://-/assets/app-initial-f5551f754e43.js',source:'be620740a6218c263b32e3692ed2e40768624d984662731b0cbb359af47ebe8e',patched:{speed:'876e96728da1a7431a33bf9494c1c260faa5bde151a1e602a13f6db6b4789929',locale:'7a7a679d1d461961d3d7d4f1fb7aadf59c759ace0fa1aa48db1c085b2aef683d','speed-locale':'4c32ffa56c3a76f9ce54ca0962ccdac366f6685fe22eaacdbf34bc8380d36d1b'},earlyBootstrap:'.vite/build/early-bootstrap.js',bootstrap:'.vite/build/bootstrap-D18rbfeM.js',appProtocol:{asset:'.vite/build/app-protocol-DC-JCzS7.js',source:'b5fb869f9d9c3b42c2b1c3de28e154c9f2597379a8122a76263da00b3771cb19',requirement:'require("./app-protocol-DC-JCzS7.js")'},speedReplacements:currentSpeedReplacements,ultraReplacements:currentUltraReplacements,localeReplacement:currentLocaleReplacement},
  {id:'26.930.51102',version:'26.930.51102',injection:'cdp',fuseWireSha256:'352dd1a2192c4570488ed05121a0a8d3f20db7de8862181b6d6cdde148996642',asset:'webview/assets/app-initial-f9b16fbf8fc7.js',url:'app://-/assets/app-initial-f9b16fbf8fc7.js',source:'22f3ea455585cfc0508e3d3627eac161c80c849c0aace3d76d09fdebaa0aeca3',patched:{speed:'5de6f1c3edff9c936cb1e75192e28f464f731f1cede2253a54183ce49f8210a0',locale:'470630cf7208ef1e98fc07f97af6ca28b717051876f1368a57fd25609659cbca', 'speed-locale':'8349a89e0fe3a5c5159f6b437ebba8284a8242d454f9a3fc9e3b902649c856cd'},earlyBootstrap:'.vite/build/early-bootstrap.js',bootstrap:'.vite/build/bootstrap-CXJAEjVI.js',appProtocol:{asset:'.vite/build/app-protocol-DC-JCzS7.js',source:'b5fb869f9d9c3b42c2b1c3de28e154c9f2597379a8122a76263da00b3771cb19',requirement:'require("./app-protocol-DC-JCzS7.js")'},speedReplacements:currentSpeedReplacements,ultraReplacements:currentUltraReplacements,localeReplacement:currentWrappedLocaleReplacement}
]
const releaseByVersion=new Map(releases.map(profile=>[profile.version,profile]))
const replacementsFor=(profile:CodexReleaseProfile,enhancements:CodexSpeedMenuEnhancements):readonly CodexSpeedReplacement[]=>{if(profile.replacements)return profile.replacements;const ultra=profile.ultraReplacements??[],locale=profile.localeReplacement?[profile.localeReplacement]:[];return enhancements==='speed'?[...profile.speedReplacements,...ultra]:enhancements==='locale'?[...ultra,...locale]:[...profile.speedReplacements,...ultra,...locale]}
function uniqueModuleImports(imports:string[]):string[]{return [...new Set(imports)].filter(path=>path.startsWith('./')&&path.endsWith('.js'))}
const hash=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex')
// Composer anchors — the rare term combination that uniquely marks the module
// holding the locale and reasoning-effort (ultra) feature structures. Used only
// as a cheap prefilter to pick a single reachable chunk; capability detection
// then runs on that chunk and remains the authority for any actual edit.
type Node={type:string;start:number;end:number;[key:string]:any}
function rspackChunkHashObject(expression:Node|undefined):Node|undefined {
  if(expression?.type==='ObjectExpression')return expression
  // New Rspack runtimes memoize the chunk table as
  // (__codex_chunks_N ??= { id: "hash", ... })[chunkId].
  if((expression?.type==='AssignmentExpression'||expression?.type==='LogicalExpression')&&expression.right?.type)return rspackChunkHashObject(expression.right)
  return
}
const composerAnchors=['locale_source','enable_i18n','systemLocale','ideLocale','Failed to load locale messages','includeUltraReasoningEffort','hasModelSupportingUltraReasoningEffort','supportedReasoningEfforts.filter']
const rspackChunkRefs=(source:string):string[]=>{const ids=new Set<string>();for(const match of source.matchAll(/\.e\((\d{1,9})\)/g))ids.add(match[1]);return [...ids]}
// The app:// URL the renderer requests mirrors the archive path under webview/.
// Keep every segment after `webview/` (e.g. assets/async/<id>.<hash>.js); a
// basename-only URL silently misses chunks that live in a subdirectory.
const assetUrl=(asset:string):string=>'app://-/'+asset.replace(/^webview\//,'')
// The runtime maps a chunk id to its hashed filename inside `__webpack_require__.u`
// as `"assets/async/"+e+"."+({id:"hash",…})[e]+".js"`. Parse that single large
// string→string object from the entry scripts; empty for a non-rspack page.
function collectRspackChunkHashes(source:string,hashes:Record<string,string>):void {
  if(!source.includes('assets/async/'))return
  let program:Node
  try{program=parseScript(source,{ecmaVersion:'latest',sourceType:'module'}) as unknown as Node}catch{return}
  const stack:Node[]=[program]
  while(stack.length){
    const node=stack.pop()!
    if(node.type==='AssignmentExpression'&&node.left?.type==='MemberExpression'&&(node.left.property?.name==='u'||node.left.property?.value==='u')&&['ArrowFunctionExpression','FunctionExpression'].includes(node.right?.type)){
      const runtime:Node[]=[node.right.body]
      while(runtime.length){
        const current=runtime.pop()!
        const table=current.type==='MemberExpression'&&current.computed?rspackChunkHashObject(current.object):undefined
        if(table&&table.properties.length>1000){
          for(const property of table.properties){
            if(property.type!=='Property'||property.value?.type!=='Literal'||typeof property.value.value!=='string')continue
            const key=property.key.type==='Literal'?String(property.key.value):property.key.name
            if(typeof key==='string'&&/^\d+$/.test(key)&&/^[\w-]+$/.test(property.value.value))hashes[key]=property.value.value
          }
        }
        for(const value of Object.values(current)){
          if(value&&typeof value==='object'&&typeof (value as Node).type==='string')runtime.push(value as Node)
          else if(Array.isArray(value))for(const child of value)if(child&&typeof child.type==='string')runtime.push(child)
        }
      }
    }
    for(const value of Object.values(node)){
      if(value&&typeof value==='object'&&typeof (value as Node).type==='string')stack.push(value as Node)
      else if(Array.isArray(value))for(const child of value)if(child&&typeof child.type==='string')stack.push(child)
    }
  }
}
// Walk the chunk-load graph breadth-first from the verified entry scripts,
// bounded by depth/reads/bytes. mode 'unique' stops at the first depth with a
// match and returns it only if that level is unambiguous (the composer). mode
// 'all' keeps going to maxDepth and returns every match (the service-tier UI
// module rspack inlines into several chunks). Bodies are read one at a time and
// discarded unless matched, so the caps bound cumulative reads, not memory.
function walkRspackChunks(reader:CodexSpeedMenuReader,archive:string,entryScripts:readonly string[],predicate:(body:string)=>boolean,mode:'unique'|'all',maxDepth:number):{asset:string;source:string}[] {
  const walk=(read:ArchiveRead)=>walkChunkGraph(read,entryScripts,predicate,mode,maxDepth)
  if(reader.withArchiveIndex)return reader.withArchiveIndex(archive,walk)
  return walk((entry,limit)=>reader.archive(archive,entry,limit))
}

type ArchiveRead=(entry:string,limit:number)=>Buffer

function walkChunkGraph(readEntry:ArchiveRead,entryScripts:readonly string[],predicate:(body:string)=>boolean,mode:'unique'|'all',maxDepth:number):{asset:string;source:string}[] {
  const visited=new Set<string>(),matches:{asset:string;source:string}[]=[]
  let depth=0,reads=0,bytes=0
  const inspect=(asset:string,source:string)=>{
    bytes+=Buffer.byteLength(source);if(bytes>512*1024*1024)throw new Error('rspack chunk graph byte limit')
    if(predicate(source))matches.push({asset,source})
  }
  // Shared modules can move between an HTML entry and a lazy chunk. Treat
  // distinct entry URLs as one complete BFS level, including ambiguity checks.
  const hashes:Record<string,string>={}
  let frontier=new Set<string>()
  for(const name of new Set(entryScripts)){
    if(++reads>16384)throw new Error('rspack chunk graph entry limit')
    const asset='webview/assets/'+name,source=readEntry(asset,4*1024*1024).toString('utf8')
    inspect(asset,source)
    collectRspackChunkHashes(source,hashes)
    for(const id of rspackChunkRefs(source))frontier.add(id)
  }
  if(!Object.keys(hashes).length)return []
  while(frontier.size&&depth<maxDepth&&(mode==='all'||!matches.length)){
    const next=new Set<string>()
    for(const id of frontier){
      if(visited.has(id))continue
      visited.add(id)
      const chunkHash=hashes[id];if(!chunkHash)continue
      if(++reads>16384)throw new Error('rspack chunk graph entry limit')
      const asset='webview/assets/async/'+id+'.'+chunkHash+'.js'
      let body:string
      try{body=readEntry(asset,32*1024*1024).toString('utf8')}catch{continue}
      inspect(asset,body)
      for(const child of rspackChunkRefs(body))if(!visited.has(child))next.add(child)
    }
    depth++
    frontier=next
  }
  return matches
}
function findRspackChunk(reader:CodexSpeedMenuReader,archive:string,entryScripts:readonly string[],predicate:(body:string)=>boolean):{asset:string;source:string}|undefined {
  const matches=walkRspackChunks(reader,archive,entryScripts,predicate,'unique',6)
  return matches.length===1?matches[0]:undefined
}
function discoverRspackComposer(reader:CodexSpeedMenuReader,archive:string,entryScripts:readonly string[],parts:unknown[]):{asset:string;source:string}|undefined {
  const digest=reader.digest??hash
  const match=findRspackChunk(reader,archive,entryScripts,body=>composerAnchors.every(term=>body.includes(term)))
  if(!match)return undefined
  parts.push('rspack',match.asset,digest(match.source))
  return match
}
function offsetRspackReplacements(replacements:readonly CodexSpeedReplacement[],offset:number):CodexSpeedReplacement[]{return replacements.map(replacement=>({...replacement,offset:replacement.offset===undefined?undefined:replacement.offset+offset}))}
function rspackFeatureResource(reader:CodexSpeedMenuReader,asset:string,sourceBody:string,replacements:readonly CodexSpeedReplacement[]):NonNullable<CodexReleaseProfile['separateUltraResources']>[number]{
  const digest=reader.digest??hash,source=digest(sourceBody),patched=applyCodexUiReplacements(sourceBody,replacements)
  return {id:asset,asset,url:assetUrl(asset),source,sourceBody,replacements,patchedSha256:digest(patched)}
}
const sentinel=Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX')

export interface CodexSpeedMenuInspection {
  supported:boolean
  reason:string
  fingerprint:string
  version?:string
  assetURL?:string
  sourceSha256?:string
  patchedSha256?:string
  enhancements?:CodexSpeedMenuEnhancements
  transport?:'preload'|'cdp'
  features?:readonly CodexUiFeature[]
  featureSupport?:CodexUiFeatureSupports
  forkCompatibility?:boolean
}
export interface CodexSpeedMenuInspectOptions {application:string;executable:string;platform?:NodeJS.Platform;enhancements?:CodexSpeedMenuEnhancements;features?:readonly CodexUiFeature[]}
export interface CodexSpeedMenuReader {
  canonical(path:string):string
  identity(path:string):string
  exists?(path:string):boolean
  file(path:string,limit:number):Buffer
  archive(path:string,entry:string,limit:number):Buffer
  fuseWires(path:string):Buffer[]
  /** Dependency injection for isolated fixtures; production always uses SHA256. */
  digest?(value:string|Buffer):string
  /** Optional: parse the asar header once and return a per-entry reader. The
   * graph walk reads thousands of chunks, so re-parsing the multi-MB header per
   * entry (what `archive` does) is O(n²); production supplies this. Fixtures may
   * omit it and the walk falls back to `archive`. */
  withArchiveIndex?<T>(path:string,inspect:(read:ArchiveRead)=>T):T
}
export interface CodexSpeedMenuHook {script:string;manifest:string;statusLog:string;env:Record<string,string>;transport?:'preload'|'cdp';manifestSha256?:string;patchedBody?:string;features?:readonly CodexUiFeature[];resourceIdsByFeature?:Partial<Record<CodexUiFeature,string[]>>;requiredModeByFeature?:Partial<Record<CodexUiFeature,'all'|'any'>>}
export interface CodexSpeedMenuPrepareOptions {
  inspection:CodexSpeedMenuInspection
  directory:string
  desktopDirectory:string
  executable:string
  nonce:string
  hookDirectory?:string
}
export interface CodexSpeedMenuStatusScope {statusLog:string;nonce:string;executable:string;directory:string;pid?:number;enhancements?:CodexSpeedMenuEnhancements;feature?:CodexUiFeature;requiredResourceIds?:readonly string[];requiredMode?:'all'|'any'}
export interface CodexSpeedMenuStatus {state:'pending'|'active'|'fallback';reason?:string}

function boundedFile(path:string,limit:number):Buffer {
  const fd=rawFS.openSync(path,rawFS.constants.O_RDONLY|rawFS.constants.O_NOFOLLOW|rawFS.constants.O_NONBLOCK)
  try{
    const stat=rawFS.fstatSync(fd)
    if(!stat.isFile()||stat.size>limit)throw new Error('file limit')
    const body=Buffer.alloc(stat.size)
    let offset=0
    while(offset<body.length){const size=rawFS.readSync(fd,body,offset,body.length-offset,offset);if(!size)throw new Error('short read');offset+=size}
    return body
  }finally{rawFS.closeSync(fd)}
}
function packedFile(path:string,entry:string,limit:number):Buffer {
  return withPackedIndex(path,read=>read(entry,limit))
}
function scanFuseWires(path:string):Buffer[] {
  const fd=rawFS.openSync(path,rawFS.constants.O_RDONLY|rawFS.constants.O_NOFOLLOW|rawFS.constants.O_NONBLOCK)
  try{
    const stat=rawFS.fstatSync(fd)
    if(!stat.isFile()||stat.size>1024*1024*1024)throw new Error('framework type')
    const wires:Buffer[]=[],chunk=Buffer.alloc(1024*1024),seen=new Set<number>()
    let position=0,tail=Buffer.alloc(0)
    while(position<stat.size){
      const n=rawFS.readSync(fd,chunk,0,Math.min(chunk.length,stat.size-position),position)
      if(!n)throw new Error('short framework read')
      const data=Buffer.concat([tail,chunk.subarray(0,n)]),base=position-tail.length
      let start=0
      for(;;){
        const found=data.indexOf(sentinel,start);if(found<0)break;start=found+1
        const absolute=base+found
        if(seen.has(absolute))continue
        const header=Buffer.alloc(2),wireOffset=absolute+sentinel.length
        if(rawFS.readSync(fd,header,0,2,wireOffset)!==2||header[1]>64||header[1]<3)throw new Error('fuse wire')
        const wire=Buffer.alloc(header[1]+2)
        if(rawFS.readSync(fd,wire,0,wire.length,wireOffset)!==wire.length)throw new Error('fuse wire truncated')
        wires.push(wire);seen.add(absolute)
        if(wires.length>16)throw new Error('fuse count')
      }
      tail=Buffer.from(data.subarray(Math.max(0,data.length-sentinel.length+1)));position+=n
    }
    return wires
  }finally{rawFS.closeSync(fd)}
}
// Keep a single file descriptor for each synchronous walk, including when
// the archive changes during an update or a graph limit aborts the walk.
function withPackedIndex<T>(path:string,inspect:(read:ArchiveRead)=>T):T {
  const fd=rawFS.openSync(path,rawFS.constants.O_RDONLY|rawFS.constants.O_NOFOLLOW|rawFS.constants.O_NONBLOCK)
  try{
    return inspect(packedIndex(fd))
  }finally{rawFS.closeSync(fd)}
}

function packedIndex(fd:number):ArchiveRead {
  const read=(offset:number,length:number)=>{
    const result=Buffer.alloc(length);let count=0
    while(count<length){const n=rawFS.readSync(fd,result,count,length-count,offset+count);if(!n)throw new Error('short archive read');count+=n}
    return result
  }
  const stat=rawFS.fstatSync(fd)
  if(!stat.isFile()||stat.size<16){throw new Error('archive type')}
  const size=read(0,8)
  if(size.readUInt32LE(0)!==4){throw new Error('archive size pickle')}
  const headerSize=size.readUInt32LE(4)
  if(headerSize<8||headerSize>32*1024*1024||headerSize+8>stat.size){throw new Error('archive header limit')}
  const header=read(8,headerSize),jsonSize=header.readUInt32LE(4)
  if(header.readUInt32LE(0)!==headerSize-4||jsonSize>headerSize-8){throw new Error('archive header pickle')}
  const root=JSON.parse(header.subarray(8,8+jsonSize).toString('utf8')) as any
  const base=8+headerSize
  return (entry:string,limit:number):Buffer=>{
    let item:any=root
    for(const part of entry.split('/')){
      if(!part||part==='.'||part==='..'||!item?.files||!Object.hasOwn(item.files,part))throw new Error('archive entry')
      item=item.files[part]
    }
    if(item?.link||item?.unpacked||item?.files||!Number.isSafeInteger(item?.size)||item.size<0||item.size>limit||typeof item.offset!=='string'||!/^\d+$/.test(item.offset))throw new Error('archive entry type')
    const offset=Number(item.offset)+base
    if(!Number.isSafeInteger(offset)||offset<base||offset+item.size>stat.size)throw new Error('archive entry bounds')
    return read(offset,item.size)
  }
}
const defaultReader:CodexSpeedMenuReader={
  canonical:path=>rawFS.realpathSync(path),
  exists:path=>rawFS.lstatSync(path,{throwIfNoEntry:false})!==undefined,
  identity:path=>{const s=rawFS.lstatSync(path);if(!s.isFile()||s.isSymbolicLink())throw new Error('resource type');return JSON.stringify([path,s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs])},
  file:boundedFile,archive:packedFile,fuseWires:scanFuseWires,withArchiveIndex:withPackedIndex
}
const checked=new WeakMap<CodexSpeedMenuInspection,{options:CodexSpeedMenuInspectOptions;reader:CodexSpeedMenuReader;profile:CodexReleaseProfile;rendererArchive?:string;features?:CodexUiFeature[]}>()
const inspectionCache=new Map<string,CodexSpeedMenuInspection>()

function patch(source:string,profile:CodexReleaseProfile,enhancements:CodexSpeedMenuEnhancements):string {
  if(profile.replacements?.every(r=>r.offset!==undefined))return applyCodexUiReplacements(source,profile.replacements)
  let result=source
  for(const replacement of replacementsFor(profile,enhancements)){
    const start=result.indexOf(replacement.begin)
    if(start<0||result.indexOf(replacement.begin,start+1)!==-1)throw new Error('patch start')
    const end=result.indexOf(replacement.end,start+replacement.begin.length)
    if(end<0)throw new Error('patch end')
    const body=result.slice(start,end)
    if(body.split(replacement.before).length!==2)throw new Error('patch count')
    result=result.slice(0,start)+body.replace(replacement.before,replacement.after)+result.slice(end)
  }
  return result
}
function patchSemantic(source:string,replacements:readonly CodexSpeedReplacement[]):string {
  if(replacements.length&&replacements.every(replacement=>replacement.offset!==undefined))return applyCodexUiReplacements(source,replacements)
  let result=source
  for(const replacement of replacements){
    if(replacement.offset!==undefined){const offset=replacement.offset;if(result.slice(offset,offset+replacement.before.length)!==replacement.before)throw new Error('patch offset');result=result.slice(0,offset)+replacement.after+result.slice(offset+replacement.before.length);continue}
    const start=result.indexOf(replacement.begin),end=start<0?-1:result.indexOf(replacement.end,start+replacement.begin.length)
    if(start<0||result.indexOf(replacement.begin,start+1)!==-1||end<0)throw new Error('patch marker')
    const body=result.slice(start,end);if(body.split(replacement.before).length!==2)throw new Error('patch count')
    result=result.slice(0,start)+body.replace(replacement.before,replacement.after)+result.slice(end)
  }
  return result
}
/**
 * Historical hash-pinned inspection retained for old bundles. New versions
 * enter through the semantic capability inspector below instead of being
 * rejected merely because their package version is absent from the table.
 */
function inspectCodexSpeedMenuPinned(options:CodexSpeedMenuInspectOptions,reader:CodexSpeedMenuReader=defaultReader):CodexSpeedMenuInspection {
  if(options.features)return inspectCodexDesktopUi(options,reader)
  const enhancements=options.enhancements??'speed'
  const parts:unknown[]=[options.application,options.executable,options.platform??process.platform,enhancements],digest=reader.digest??hash
  let version:string|undefined,profile:CodexReleaseProfile|undefined,cacheKey:string|undefined
  const finish=(supported:boolean,reason:string):CodexSpeedMenuInspection=>{
    const patchedSha256=profile?.patched[enhancements]
    const result=Object.freeze({supported,reason,fingerprint:hash(JSON.stringify(parts)),...(version?{version}:{}),...(supported&&profile&&patchedSha256?{assetURL:profile.url,sourceSha256:profile.source,patchedSha256,enhancements,transport:profile.injection}:{})})
    if(supported&&profile)checked.set(result,{options:{...options,enhancements},reader,profile})
    if(cacheKey&&supported){if(inspectionCache.size>=16)inspectionCache.delete(inspectionCache.keys().next().value!);inspectionCache.set(cacheKey,result)}
    return result
  }
  if(!['speed','locale','speed-locale'].includes(enhancements))return finish(false,'未知的 Codex 界面适配模式，使用原界面')
  if((options.platform??process.platform)!=='darwin')return finish(false,'当前平台暂不支持 Codex 速度菜单')
  try{
    if(!isAbsolute(options.application)||!options.application.endsWith('.app')||reader.canonical(options.application)!==options.application||reader.canonical(options.executable)!==options.executable||dirname(options.executable)!==join(options.application,'Contents','MacOS'))return finish(false,'客户端路径不符合隔离启动要求')
    const archive=join(options.application,'Contents','Resources','app.asar'),framework=reader.canonical(join(options.application,'Contents','Frameworks','Codex Framework.framework','Codex Framework'))
    if(relative(options.application,framework).startsWith('..'+sep)||isAbsolute(relative(options.application,framework)))return finish(false,'客户端框架路径不符合兼容要求')
    parts.push(reader.identity(options.executable),reader.identity(archive),reader.identity(framework))
    if(reader===defaultReader){cacheKey=hash(JSON.stringify(parts));const cached=inspectionCache.get(cacheKey);if(cached)return cached}
    const pkgBody=reader.archive(archive,'package.json',128*1024),pkg=JSON.parse(pkgBody.toString('utf8'))
    parts.push(digest(pkgBody));version=typeof pkg.version==='string'?pkg.version:undefined;profile=version?releaseByVersion.get(version):undefined
    if(pkg.name!=='openai-codex-electron'||pkg.main!=='.vite/build/early-bootstrap.js'||profile===undefined)return finish(false,'当前 Codex 版本尚未适配，使用原界面')
    parts.push(profile.id,profile.source,profile.appProtocol?.source??'legacy-bootstrap-protocol')
    const patchedSha256=profile.patched[enhancements]
    const wires=reader.fuseWires(framework);parts.push(wires.map(w=>hash(w)))
    if(!wires.length||wires.some(w=>w[0]!==1||w[1]<3||w.length!==w[1]+2))return finish(false,'此 Codex 禁用了启动兼容参数，使用原界面')
    if(profile.injection==='preload' && wires.some(w=>w[4]!==49))return finish(false,'此 Codex 禁用了启动兼容参数，使用原界面')
    if(profile.injection==='cdp' && (wires.length!==1||digest(wires[0])!==profile.fuseWireSha256))return finish(false,'此 Codex 的启动兼容参数与已审计版本不匹配，使用原界面')
    const html=reader.archive(archive,'webview/index.html',1024*1024).toString('utf8')
    const early=reader.archive(archive,profile.earlyBootstrap,1024*1024).toString('utf8')
    const bootstrap=reader.archive(archive,profile.bootstrap,16*1024*1024).toString('utf8')
    const appProtocol=profile.appProtocol?reader.archive(archive,profile.appProtocol.asset,4*1024*1024).toString('utf8'):undefined
    parts.push(digest(html),digest(early),digest(bootstrap),...(appProtocol===undefined?[]:[digest(appProtocol)]))
    if(/<script\b[^>]*\bintegrity\s*=/i.test(html)||/strict-dynamic/i.test(html)||!/script-src\s+(?:&#39;|')self(?:&#39;|')/.test(html))return finish(false,'Codex 页面完整性策略不兼容，使用原界面')
    if(!early.includes(`require("./${profile.bootstrap.slice(profile.bootstrap.lastIndexOf('/')+1)}")`)||!bootstrap.includes('require("electron")')||!bootstrap.includes('CODEX_ELECTRON_USER_DATA_PATH'))return finish(false,'Codex 资源加载方式已变化，使用原界面')
    if(profile.appProtocol){if(!bootstrap.includes(profile.appProtocol.requirement)||!appProtocol?.includes('protocol.handle(`app`,')||digest(appProtocol)!==profile.appProtocol.source)return finish(false,'Codex 协议资源已变化，使用原界面')}
    else if(!bootstrap.includes('protocol.handle(`app`,') )return finish(false,'Codex 资源加载方式已变化，使用原界面')
    const source=reader.archive(archive,profile.asset,32*1024*1024).toString('utf8'),sourceDigest=digest(source)
    parts.push(sourceDigest)
    if(sourceDigest!==profile.source||digest(patch(source,profile,enhancements))!==patchedSha256)return finish(false,'Codex 界面资源已变化，使用原界面')
    return finish(true,enhancements==='locale'?'可按语言偏好显示 Codex 内置翻译':enhancements==='speed-locale'?'可显示内置翻译并选择普通或 Fast':'可在 Codex 对话中选择普通或 Fast')
  }catch{return finish(false,'无法读取 Codex 兼容信息，使用原界面')}
}

/**
 * Compatibility entry point used by older callers. Translate the requested
 * menu into independent semantic capabilities first. Exact release profiles
 * remain a fallback for historical bundles whose renderer predates the
 * capability detector; an unknown version therefore never becomes a manager
 * release gate.
 */
export function inspectCodexSpeedMenu(options:CodexSpeedMenuInspectOptions,reader:CodexSpeedMenuReader=defaultReader):CodexSpeedMenuInspection {
  if(options.features)return inspectCodexDesktopUi(options,reader)
  const enhancements=options.enhancements??'speed'
  if(!['speed','locale','speed-locale'].includes(enhancements))return inspectCodexSpeedMenuPinned(options,reader)
  const features:readonly CodexUiFeature[]=enhancements==='speed'?['speed']:enhancements==='locale'?['locale']:['locale','speed']
  const dynamic=inspectCodexDesktopUi({...options,features},reader)
  if(dynamic.supported)return dynamic
  // Unknown/future clients stay on the official page when detection is
  // inconclusive. Only a known historical profile may use the pinned path.
  if(!dynamic.version||!releaseByVersion.has(dynamic.version))return dynamic
  return inspectCodexSpeedMenuPinned(options,reader)
}

const capabilityCache=new Map<string,ReturnType<typeof detectCodexUiCapabilities>>()
/** Inspect each requested enhancement independently on the actual installed
 * bytes. Package versions are diagnostic metadata, not admission criteria. */
export function inspectCodexDesktopUi(options:CodexSpeedMenuInspectOptions,reader:CodexSpeedMenuReader=defaultReader):CodexSpeedMenuInspection {
  const requested=codexUiFeatures.filter(feature=>(options.features??codexUiFeatures).includes(feature))
  const parts:unknown[]=[options.application,options.executable,options.platform??process.platform,requested]
  const digest=reader.digest??hash
  let version:string|undefined,cacheKey:string|undefined
  const fail=(reason:string):CodexSpeedMenuInspection=>Object.freeze({supported:false,reason,fingerprint:hash(JSON.stringify(parts)),version,features:[],featureSupport:Object.fromEntries(codexUiFeatures.map(f=>[f,{supported:false,reason}])) as CodexUiFeatureSupports})
  if((options.platform??process.platform)!=='darwin')return fail('当前平台尚未接入 Codex 桌面适配')
  if(!requested.length)return fail('未请求桌面适配功能')
  try{
    if(!isAbsolute(options.application)||!options.application.endsWith('.app')||reader.canonical(options.application)!==options.application||reader.canonical(options.executable)!==options.executable||dirname(options.executable)!==join(options.application,'Contents','MacOS'))return fail('客户端路径不符合隔离启动要求')
    const resources=join(options.application,'Contents','Resources')
    const appArchive=join(resources,'app.asar')
    // Match the desktop bootstrap's sibling archive selection. Keep the
    // renderer identity in both the inspection cache and the launch proof.
    const separateRenderer=join(resources,'webview.asar')
    const archive=reader.exists?.(separateRenderer)?separateRenderer:appArchive
    const framework=reader.canonical(join(options.application,'Contents','Frameworks','Codex Framework.framework','Codex Framework'))
    if(relative(options.application,framework).startsWith('..'+sep)||isAbsolute(relative(options.application,framework)))return fail('客户端框架路径不符合兼容要求')
    parts.push(reader.identity(options.executable),reader.identity(appArchive),reader.identity(framework))
    if(archive!==appArchive)parts.push(reader.identity(archive))
    if(reader===defaultReader){cacheKey=hash(JSON.stringify(parts));const cached=inspectionCache.get(cacheKey);if(cached)return cached}
    const pkgBody=reader.archive(appArchive,'package.json',128*1024),pkg=JSON.parse(pkgBody.toString('utf8'))
    parts.push(digest(pkgBody));version=typeof pkg.version==='string'&&pkg.version.length<100?pkg.version:undefined
    if(pkg.name!=='openai-codex-electron'||pkg.main!=='.vite/build/early-bootstrap.js')return fail('所选客户端未使用兼容的 Codex 桌面入口')
    // Package version is diagnostic only. Compatibility is decided from the
    // verified Electron entry, Fuse, protocol resource and renderer roles below.
    if(!version)return fail('无法读取当前 Codex 版本')
    const wires=reader.fuseWires(framework)
    parts.push(wires.map(w=>hash(w)))
    const expectedFuse=Buffer.from([1,9,48,49,48,48,49,49,48,48,49])
    if(wires.length!==1||!wires[0].equals(expectedFuse))return fail('此 Codex 的启动兼容参数与已审计版本不匹配')
    const html=reader.archive(archive,'webview/index.html',1024*1024).toString('utf8')
    if(/<script\b[^>]*\bintegrity\s*=/i.test(html)||/strict-dynamic/i.test(html))return fail('Codex 页面完整性策略不兼容')
    const early=reader.archive(appArchive,pkg.main,1024*1024).toString('utf8')
    const bootstrapNames=[...early.matchAll(/require\(["']\.\/(bootstrap-[\w-]+\.js)["']\)/g)].map(m=>m[1])
    if(bootstrapNames.length>1)return fail('Codex 桌面启动入口已变化')
    const bootstrap=bootstrapNames.length?'.vite/build/'+bootstrapNames[0]:pkg.main,boot=bootstrap===pkg.main?early:reader.archive(appArchive,bootstrap,16*1024*1024).toString('utf8')
    const startup=[{path:bootstrap,body:boot}],startupPaths=new Set([bootstrap])
    let startupBytes=Buffer.byteLength(boot)
    for(let i=0;i<startup.length;i++)for(const specifier of codexDesktopStartupImports(startup[i].body)){
      const path='.vite/build/'+specifier.slice(2)
      if(startupPaths.has(path))continue
      if(startupPaths.size>=64)throw new Error('desktop startup graph limit')
      startupPaths.add(path)
      const body=reader.archive(appArchive,path,16*1024*1024).toString('utf8')
      startupBytes+=Buffer.byteLength(body)
      if(startupBytes>32*1024*1024)throw new Error('desktop startup bytes limit')
      startup.push({path,body})
    }
    if(!startup.some(({body})=>/require\(["']electron["']\)/.test(body))||!startup.some(({body})=>body.includes('CODEX_ELECTRON_USER_DATA_PATH')))return fail('Codex 桌面隔离接口已变化')
    const protocolSources=startup.map(entry=>({...entry,count:codexDesktopAppProtocolCount(entry.body)})).filter(entry=>entry.count>0)
    if(protocolSources.length!==1||protocolSources[0].count!==1)return fail('Codex 应用协议注册方式尚未适配')
    parts.push(digest(html),digest(early),...startup.map(({path,body})=>[path,digest(body)]),protocolSources[0].path)
    const audited=version?releaseByVersion.get(version):undefined
    let asset=audited?.asset,source:string|undefined
    if(asset)try{source=reader.archive(archive,asset,32*1024*1024).toString('utf8')}catch{asset=undefined}
    if(!asset){
      const scripts=[...html.matchAll(/<script\b[^>]*\bsrc=["'](?:\.\/|\/)?assets\/([\w.-]+\.js)["'][^>]*>/g)].map(m=>m[1])
      if(scripts.length!==1){
        // rspack renderers (26.1029+) ship several entry scripts and no single
        // app-initial composer. Discover the composer chunk from the chunk-load
        // graph instead; fail closed on ambiguity just like the single file.
        if(!scripts.length)return fail('Codex 页面入口无法唯一识别')
        const composer=discoverRspackComposer(reader,archive,scripts,parts)
        if(!composer)return fail('Codex 功能页面无法唯一识别')
        asset=composer.asset;source=composer.source
      }else{
      const loader=reader.archive(archive,'webview/assets/'+scripts[0],2*1024*1024).toString('utf8')
      parts.push(digest(loader))
      let initial=[...new Set(loader.match(/app-initial-[\w-]+\.js/g)??[])]
      // The entry may delegate to another module before loading the composer.
      // Follow actual local imports with bounded breadth; never scan unrelated
      // archive entries or accept a second composer at the same graph depth.
      let frontier=[loader],entries=0,bytes=0
      const visited=new Set<string>(['./'+scripts[0]])
      for(let depth=0;!initial.length&&depth<3;depth++){
        const next:string[]=[],found=new Set<string>()
        for(const parent of frontier)for(const specifier of uniqueModuleImports([...codexUiDynamicImports(parent),...codexUiStaticImports(parent)])){
          if(visited.has(specifier))continue
          visited.add(specifier)
          if(++entries>64)throw new Error('renderer entry graph limit')
          let body:string
          try{body=reader.archive(archive,'webview/assets/'+specifier.slice(2),2*1024*1024).toString('utf8')}catch{continue}
          bytes+=Buffer.byteLength(body);if(bytes>16*1024*1024)throw new Error('renderer entry bytes limit')
          parts.push(specifier,digest(body));next.push(body)
          for(const child of uniqueModuleImports([...codexUiStaticImports(body),...codexUiDynamicImports(body)]))if(/^\.\/app-initial-[\w-]+\.js$/.test(child))found.add(child.slice(2))
        }
        initial=[...found];frontier=next
      }
      if(initial.length!==1)return fail('Codex 功能页面无法唯一识别')
      asset='webview/assets/'+initial[0];source=reader.archive(archive,asset,32*1024*1024).toString('utf8')
      }
    }
    const sourceDigest=digest(source!)
    parts.push(asset,sourceDigest)
    let detected:ReturnType<typeof detectCodexUiCapabilities>
    if(audited&&sourceDigest===audited.source){
      const replacements={locale:audited.localeReplacement?[audited.localeReplacement]:[],speed:[...audited.speedReplacements],ultra:[...(audited.ultraReplacements??[])]}
      detected={replacements,features:Object.fromEntries(codexUiFeatures.map(f=>[f,{supported:replacements[f].length>0,reason:replacements[f].length?'已验证的功能结构':'此客户端未包含该功能的兼容结构'}])) as CodexUiFeatureSupports}
    }else{
      const imports=codexUiAccessMapperImportPaths(source!),importedModules:Record<string,string>={}
      for(const specifier of imports){
        const path='webview/assets/'+specifier.slice(2),body=reader.archive(archive,path,32*1024*1024).toString('utf8')
        parts.push(path,digest(body));importedModules[specifier]=body
      }
      const cacheKey=hash(JSON.stringify([sourceDigest,Object.entries(importedModules).map(([path,body])=>[path,digest(body)])]))
      detected=capabilityCache.get(cacheKey)??detectCodexUiCapabilities(source!,importedModules)
      if(capabilityCache.size>=4)capabilityCache.delete(capabilityCache.keys().next().value!)
      capabilityCache.set(cacheKey,detected)
    }
    let localeResource:CodexReleaseProfile['separateLocaleResource']
    // An already-supported translation provider is in the inspected resource;
    // do not discover a second copy elsewhere in the module graph.
    const localeAlreadySupported=detected.features.locale.supported
    try{
      let graphEntries=0,graphBytes=0
      const readGraphEntry=(path:string,limit:number)=>{if(++graphEntries>256)throw new Error('renderer module graph entry limit');const body=reader.archive(archive,path,limit);graphBytes+=body.length;if(graphBytes>32*1024*1024)throw new Error('renderer module graph byte limit');return body.toString('utf8')}
      const scripts=[...html.matchAll(/<script[^>]+src="\.\/assets\/([^"]+\.js)"/g)].map(match=>match[1])
      const localeMatches:{entryPath:string;entry:string;runtimePath:string;runtimeBody:string;path:string;body:string}[]=[]
      if(!localeAlreadySupported&&scripts.length===1){
        const entryPath='webview/assets/'+scripts[0],entry=readGraphEntry(entryPath,2*1024*1024)
        const visited=new Set<string>([entryPath]),graphBodies=new Map<string,string>([[entryPath,entry]]),queue:[string,string,number][]=[]
        for(const specifier of uniqueModuleImports([...codexUiDynamicImports(entry),...codexUiStaticImports(entry)]))queue.push([entryPath,specifier,1])
        while(queue.length&&graphEntries<256&&graphBytes<32*1024*1024){
          const [parent,specifier,depth]=queue.shift()!,path='webview/assets/'+specifier.slice(2)
          if(visited.has(path))continue
          visited.add(path)
          let body:string
          try{body=readGraphEntry(path,4*1024*1024)}catch{continue}
          const parentBody=graphBodies.get(parent)
          if(parentBody&&path!==asset&&codexUiLocaleProviderSupported(parentBody,specifier,body))localeMatches.push({entryPath,entry,runtimePath:parent,runtimeBody:parentBody,path,body})
          graphBodies.set(path,body)
          if(depth<5)for(const child of uniqueModuleImports([...codexUiDynamicImports(body),...codexUiStaticImports(body)]))queue.push([path,child,depth+1])
        }
      }
      const uniqueLocaleMatches=[...new Map(localeMatches.map(match=>[match.path,match])).values()]
      if(!localeAlreadySupported&&uniqueLocaleMatches.length===1){
        const match=uniqueLocaleMatches[0],locale=detectCodexUiCapabilities(match.body),replacements=locale.replacements.locale,sourceHash=digest(match.body),patched=applyCodexUiReplacements(match.body,replacements)
        localeResource={id:match.path,asset:match.path,url:assetUrl(match.path),source:sourceHash,sourceBody:match.body,replacements,patchedSha256:digest(patched)}
        parts.push(match.entryPath,digest(match.entry),match.runtimePath,digest(match.runtimeBody),localeResource.asset,sourceHash,localeResource.patchedSha256,replacements)
      }
    }catch{/* Ambiguous locale module graph stays unsupported. */}
    const featureSupport=structuredClone(detected.features)
    if(localeResource)featureSupport.locale={supported:true,reason:'页面语言：已验证主入口、懒加载路径和语言提供器'}
    const entryScriptsForGraph=[...html.matchAll(/<script\b[^>]*\bsrc=["'](?:\.\/|\/)?assets\/([\w.-]+\.js)["'][^>]*>/g)].map(match=>match[1])
    let ultraResources:CodexReleaseProfile['separateUltraResources']
    if(entryScriptsForGraph.length>1&&(!featureSupport.locale.supported||requested.includes('ultra')&&!featureSupport.ultra?.supported))try{
      if(!featureSupport.locale.supported&&requested.includes('locale')){
        const chunks=walkRspackChunks(reader,archive,entryScriptsForGraph,body=>['locale_source','enable_i18n','systemLocale','ideLocale','Failed to load locale messages'].every(term=>body.includes(term)),'all',6)
        const matches:{asset:string;source:string;module:ReturnType<typeof codexUiRspackModules>[number];replacements:CodexSpeedReplacement[]}[]=[]
        for(const chunk of chunks)for(const module of codexUiRspackModules(chunk.source)){
          if(!module.source.includes('locale_source'))continue
          try{matches.push({asset:chunk.asset,source:chunk.source,module,replacements:codexUiRspackLocaleReplacements(module.source)})}catch{/* A different locale role remains untouched. */}
        }
        const unique=[...new Map(matches.map(match=>[`${match.asset}:${match.module.id}`,match])).values()]
        if(unique.length===1){
          const match=unique[0],replacements=offsetRspackReplacements(match.replacements,match.module.start)
          localeResource=rspackFeatureResource(reader,match.asset,match.source,replacements)
          featureSupport.locale={supported:true,reason:'页面语言：已验证 Rspack locale provider 模块'}
          parts.push('rspack-locale',match.asset,match.module.id,localeResource.source,localeResource.patchedSha256,replacements)
        }
      }
      if(!featureSupport.ultra?.supported&&requested.includes('ultra')){
        const composerModules=codexUiRspackModules(source!),catalogues:{module:typeof composerModules[number];replacements:CodexSpeedReplacement[]}[]=[]
        let gates:CodexSpeedReplacement[]=[]
        for(const module of composerModules){
          if(module.source.includes('includeUltraReasoningEffort')&&module.source.includes('hasModelSupportingUltraReasoningEffort'))try{catalogues.push({module,replacements:codexUiRspackUltraCatalogueReplacements(module.source)})}catch{/* Keep ambiguous catalogue roles unsupported. */}
          if(module.source.includes('536305374')&&module.source.includes('ultra'))try{gates.push(...offsetRspackReplacements(codexUiRspackUltraGateReplacements(module.source),module.start))}catch{/* Keep ambiguous persistence gates unchanged. */}
        }
        // Recent builds pass the optional Ultra preference through model/list.
        // Respect explicit opt-outs and keep the model's own list of efforts.
        const selection=catalogues.length===1&&gates.length===1?codexUiRspackUltraSelection(composerModules):undefined
        if(selection){
          ultraResources=[rspackFeatureResource(reader,asset,source!,[selection,...gates])]
          featureSupport.ultra={supported:true,reason:'Ultra 推理：已验证模型列表和偏好设置'}
          parts.push('rspack-ultra-selection',asset,ultraResources[0].patchedSha256)
        }else if(catalogues.length===1&&gates.length>=3&&gates.length<=12){
          const catalogue=catalogues[0],catalogueReplacements=offsetRspackReplacements(catalogue.replacements,catalogue.module.start)
          ultraResources=[rspackFeatureResource(reader,asset,source!,[...catalogueReplacements,...gates])]
          featureSupport.ultra={supported:true,reason:'Ultra 推理：已验证模型目录及 Ultra 持久化门禁'}
          for(const resource of ultraResources)parts.push('rspack-ultra',resource.asset,resource.source,resource.patchedSha256,resource.replacements)
        }
      }
    }catch{/* Ambiguous Rspack locale/Ultra modules stay on the official renderer. */}
    // rspack moves the service-tier UI into its own chunk, away from the locale/
    // ultra composer. When Fast is requested and absent from the composer, find
    // that chunk by its control anchors, resolve its cross-chunk access mapper,
    // and detect Fast there as an independent patch resource.
    let speedResources:CodexReleaseProfile['separateSpeedResources']
    if(requested.includes('speed')&&!featureSupport.speed.supported&&entryScriptsForGraph.length>1)try{
      // The consumer may be in a different chunk from the shared hook.
      // Verify the import once, then include every reachable copy of that hook.
      const isHook=(body:string)=>['serviceTierAccess','isPending','personalAccessToken','amazonBedrock'].every(term=>body.includes(term))
      const isConsumer=(body:string)=>['serviceTierAccess','serviceTierSettings','availableOptions','setServiceTier'].every(term=>body.includes(term))
      const candidates=walkRspackChunks(reader,archive,entryScriptsForGraph,body=>isHook(body)||isConsumer(body),'all',6)
      const consumers=candidates.filter(chunk=>isConsumer(chunk.source))
      const verifiedProviders=new Map<string,boolean>()
      const byMapper=new Map<string,{chunk:{asset:string;source:string};module:ReturnType<typeof codexUiRspackModules>[number]}[]>()
      for(const chunk of candidates.filter(chunk=>isHook(chunk.source)))for(const module of codexUiRspackModules(chunk.source)){
        if(!isHook(module.source))continue
        if(!verifiedProviders.has(module.id)){
          verifiedProviders.set(module.id,consumers.some(consumer=>codexUiRspackHasServiceTierConsumer(consumer.source,module.id)))
        }
        if(!verifiedProviders.get(module.id))continue
        const mapperModule=codexUiRspackServiceTierMapperModule(module.source)
        if(!mapperModule)continue
        const list=byMapper.get(mapperModule)??[];list.push({chunk,module});byMapper.set(mapperModule,list)
      }
      const ranked=[...byMapper.entries()].sort((left,right)=>right[1].length-left[1].length)
      const [mapperModule,copies]=ranked.length&&(!ranked[1]||ranked[0][1].length>ranked[1][1].length)?ranked[0]:[]
      if(mapperModule&&copies?.length){
        const mapperChunk=findRspackChunk(reader,archive,entryScriptsForGraph,body=>['fast_mode','ultrafast_mode','supportsIndependentSpeedModes'].every(term=>body.includes(term))&&codexUiRspackModules(body).some(module=>module.id===mapperModule))
        if(mapperChunk){
          const resources:Array<NonNullable<CodexReleaseProfile['separateSpeedResources']>[number]>=[]
          for(const copy of [...new Map(copies.map(value=>[value.chunk.asset,value])).values()]){
            const local=codexUiRspackServiceTierHookReplacements(copy.module.source,{[mapperModule]:mapperChunk.source})
            const replacements=offsetRspackReplacements(local,copy.module.start)
            applyCodexUiReplacements(copy.chunk.source,replacements)
            resources.push(rspackFeatureResource(reader,copy.chunk.asset,copy.chunk.source,replacements))
          }
          if(resources.length){
            speedResources=resources
            featureSupport.speed={supported:true,reason:`普通 / Fast：已在 ${resources.length} 个档位 chunk 验证本地身份与服务商要求映射`}
            for(const resource of resources)parts.push('rspack-service-tier',resource.asset,resource.source,resource.patchedSha256,resource.replacements)
            parts.push(mapperModule,digest(mapperChunk.source))
          }
        }
      }
    }catch{/* The 26.1103 host-scoped service-tier contract stays disabled on any mismatch. */}
    // rspack inlines the service-tier UI module into several chunks spread across
    // graph hops 3-4, and which copy executes is set by runtime chunk-load order
    // (last registration before first require wins) — not knowable statically. So
    // patch every copy. Discovery stays cheap by gating the BFS on a plain-text
    // control-term filter (~10 candidates) and running the AST confirmation only
    // on those, never on every traversed chunk. locale/ultra are unaffected.
    if(requested.includes('speed')&&!featureSupport.speed.supported&&entryScriptsForGraph.length>1)try{
      const candidates=walkRspackChunks(reader,archive,entryScriptsForGraph,body=>['serviceTierAccess','setServiceTier','availableOptions'].every(term=>body.includes(term)),'all',4)
      // Confirm each candidate is the real UI chunk by resolving its access
      // mapper module; group by module id so only genuine copies (sharing one
      // mapper) are patched and an incidental match cannot wedge the set.
      const byMapper=new Map<string,typeof candidates>()
      for(const chunk of candidates){const mod=codexUiRspackMapperModule(chunk.source);if(mod){const list=byMapper.get(mod)??[];list.push(chunk);byMapper.set(mod,list)}}
      const [mapperModule,speedChunks]=[...byMapper.entries()].sort((a,b)=>b[1].length-a[1].length)[0]??[]
      if(mapperModule&&speedChunks?.length){
        const mapperChunk=findRspackChunk(reader,archive,entryScriptsForGraph,body=>body.includes(mapperModule)&&['fast_mode','ultrafast_mode','supportsIndependentSpeedModes'].every(term=>body.includes(term)))
        if(mapperChunk){
          const resources:Array<NonNullable<CodexReleaseProfile['separateSpeedResources']>[number]>=[]
          for(const chunk of speedChunks){
            const speedDetected=detectCodexUiCapabilities(chunk.source,{[mapperModule]:mapperChunk.source})
            if(!speedDetected.features.speed.supported||!speedDetected.replacements.speed.length){resources.length=0;break}
            const reps=speedDetected.replacements.speed,speedHash=digest(chunk.source),patched=applyCodexUiReplacements(chunk.source,reps)
            resources.push({id:chunk.asset,asset:chunk.asset,url:assetUrl(chunk.asset),source:speedHash,sourceBody:chunk.source,replacements:reps,patchedSha256:digest(patched)})
          }
          if(resources.length){
            speedResources=resources
            featureSupport.speed={supported:true,reason:`普通 / Fast：已在 ${resources.length} 个档位 chunk 验证访问映射与授权契约`}
            for(const resource of resources)parts.push(resource.asset,resource.source,resource.patchedSha256,resource.replacements)
            parts.push(mapperModule,digest(mapperChunk.source))
          }
        }
      }
    }catch{/* Ambiguous or unreachable speed chunk stays on the official page. */}
    let forkResources:CodexReleaseProfile['forkResources']
    try{
      const contract=codexForkPlacementContract(source!)
      if(contract&&entryScriptsForGraph.length>1){
        const chunks=walkRspackChunks(reader,archive,entryScriptsForGraph,body=>body.includes('App-server fork is not ready:')&&body.includes('forkConversationFromLatest')&&body.includes('readResumeInputs'),'all',4)
        const copies=chunks.flatMap(chunk=>codexUiRspackModules(chunk.source).filter(module=>module.source.includes('App-server fork is not ready:')&&module.source.includes('readResumeInputs')).map(module=>({chunk,module,replacements:codexForkPlacementReplacements(module.source,contract)})))
        // The same module is inlined into several chunks. Any of those copies
        // can register first, so patch the verified role in every copy.
        if(copies.length&&new Set(copies.map(copy=>copy.module.id)).size===1&&copies.every(copy=>copy.replacements.length===2)){
          forkResources=copies.map(({chunk,module,replacements})=>rspackFeatureResource(reader,chunk.asset,chunk.source,offsetRspackReplacements(replacements,module.start)))
        }
      }
      if(forkResources)for(const resource of forkResources)parts.push(resource.asset,resource.source,resource.patchedSha256,resource.replacements)
    }catch{/* Unknown placement contracts keep the original client behavior. */}
    const features=requested.filter(f=>featureSupport[f].supported)
    const separated=(feature:CodexUiFeature):boolean=>(feature==='locale'&&!!localeResource)||(feature==='speed'&&!!speedResources)||(feature==='ultra'&&!!ultraResources)
    const replacements=features.filter(feature=>!separated(feature)).flatMap(f=>detected.replacements[f]).sort((a,b)=>(b.offset??0)-(a.offset??0))
    parts.push(featureSupport,features,replacements)
    if(!features.length&&!forkResources?.length)return {...fail('客户端页面功能结构尚未兼容'),featureSupport}
    const profile:CodexReleaseProfile={id:'capabilities',version:version??'',injection:wires[0][4]===49?'preload':'cdp',asset,url:assetUrl(asset),source:sourceDigest,patched:{speed:'',locale:'','speed-locale':''},earlyBootstrap:pkg.main,bootstrap,speedReplacements:[],replacements,...(localeResource?{separateLocaleResource:localeResource}:{}),...(speedResources?{separateSpeedResources:speedResources}:{}),...(ultraResources?{separateUltraResources:ultraResources}:{}),...(forkResources?{forkResources}:{})}
    const patchedDigest=digest(patchSemantic(source!,replacements))
    profile.patched={speed:patchedDigest,locale:patchedDigest,'speed-locale':patchedDigest}
    const result:CodexSpeedMenuInspection=Object.freeze({supported:true,reason:features.length===requested.length?'所选功能已通过兼容检测':'部分功能可用，请查看各项兼容状态',fingerprint:hash(JSON.stringify(parts)),version,features,featureSupport,...(forkResources?{forkCompatibility:true}:{}),assetURL:profile.url,sourceSha256:sourceDigest,patchedSha256:patchedDigest,enhancements:options.enhancements??'speed-locale',transport:profile.injection})
    checked.set(result,{options:{...options,features:requested},reader,profile,rendererArchive:archive,features})
    if(cacheKey){if(inspectionCache.size>=16)inspectionCache.delete(inspectionCache.keys().next().value!);inspectionCache.set(cacheKey,result)}
    return result
  }catch{return fail('无法验证 Codex 桌面兼容资源')}
}

function privateDirectory(path:string):void {
  const s=rawFS.lstatSync(path)
  if(s.isSymbolicLink()||!s.isDirectory()||rawFS.realpathSync(path)!==path||(process.getuid&&s.uid!==process.getuid())||(s.mode&0o022))throw new Error('private directory')
}
function atomicFile(path:string,body:string):void {
  const temporary=path+'.'+randomUUID()+'.tmp'
  const fd=rawFS.openSync(temporary,rawFS.constants.O_WRONLY|rawFS.constants.O_CREAT|rawFS.constants.O_EXCL|rawFS.constants.O_NOFOLLOW,0o600)
  try{rawFS.writeFileSync(fd,body,'utf8');rawFS.fsyncSync(fd)}finally{rawFS.closeSync(fd)}
  try{rawFS.linkSync(temporary,path)}finally{rawFS.unlinkSync(temporary)}
}
function atomicBytes(path:string,body:Buffer):void {
  const temporary=path+'.'+randomUUID()+'.tmp'
  const fd=rawFS.openSync(temporary,rawFS.constants.O_WRONLY|rawFS.constants.O_CREAT|rawFS.constants.O_EXCL|rawFS.constants.O_NOFOLLOW,0o600)
  try{rawFS.writeFileSync(fd,body);rawFS.fsyncSync(fd)}finally{rawFS.closeSync(fd)}
  try{rawFS.linkSync(temporary,path)}finally{rawFS.unlinkSync(temporary)}
}
// This source executes only in the selected instance's main Electron process.
const hookSource=String.raw`'use strict';
(() => {
  // NODE_OPTIONS preloads are inherited by Workers. Only the main thread
  // owns the instance's resource handler and may publish its status.
  const {isMainThread,threadId} = require('node:worker_threads');
  if (process.type !== 'browser' || !isMainThread || threadId !== 0) return;
  const fs = require('node:fs'), Module = require('node:module'), {createHash} = require('node:crypto');
  const expected = __EXPECTED__, manifestDigest = __MANIFEST_DIGEST__;
  const digest = value => createHash('sha256').update(value).digest('hex');
  const privateHookDirectory = () => { const stat=fs.lstatSync(expected.hookDirectory); return stat.isDirectory()&&!stat.isSymbolicLink()&&fs.realpathSync(expected.hookDirectory)===expected.hookDirectory&&(!process.getuid||stat.uid===process.getuid())&&!(stat.mode&0o022); };
  const log = (kind, reason, resourceId) => { try {
    if(!privateHookDirectory())return;
    const fd = fs.openSync(expected.statusLog, fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_NOFOLLOW);
    try { const stat = fs.fstatSync(fd); if (!stat.isFile() || stat.size > 65536 || (process.getuid && stat.uid !== process.getuid()) || (stat.mode & 0o022)) return;
      fs.writeSync(fd, JSON.stringify({time:Date.now(),pid:process.pid,mainThread:isMainThread,threadId,nonce:expected.nonce,executable:expected.executable,directory:expected.home,kind,...(reason?{reason}:{}),...(resourceId?{resourceId}:{})})+'\n');
    } finally { fs.closeSync(fd); }
  } catch {} };
  const hasArg = value => process.argv.filter(arg => arg === value).length === 1;
  if (process.execPath !== expected.executable || process.env.CODEX_HOME !== expected.home || process.env.CODEX_ELECTRON_USER_DATA_PATH !== expected.desktopDirectory || !hasArg('--cml-instance='+expected.nonce) || process.argv.filter(arg=>arg.startsWith('--cml-instance=')).length !== 1 || !hasArg('--user-data-dir='+expected.desktopDirectory) || process.env.CML_CODEX_SPEED_MENU_MANIFEST !== expected.manifest || process.env.CML_CODEX_SPEED_MENU_LOG !== expected.statusLog) { log('disabled','scope'); return; }
  let manifest;
  try {
    if(!privateHookDirectory())throw Error();
    const fd=fs.openSync(expected.manifest,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
    let body; try {const stat=fs.fstatSync(fd);if(!stat.isFile()||stat.size>65536)throw Error();body=fs.readFileSync(fd,'utf8');}finally{fs.closeSync(fd);}
    if(digest(body)!==manifestDigest)throw Error(); manifest=JSON.parse(body);
    if(manifest.version!==2||manifest.home!==expected.home||manifest.desktopDirectory!==expected.desktopDirectory||manifest.executable!==expected.executable||manifest.nonce!==expected.nonce||manifest.enhancements!==expected.enhancements||!Array.isArray(manifest.resources)||JSON.stringify(manifest.resources)!==JSON.stringify(expected.resources)||JSON.stringify(manifest.resourceIdsByFeature)!==JSON.stringify(expected.resourceIdsByFeature))throw Error();
  } catch {log('disabled','manifest');return;}
  const originalLoad=Module._load;let installed=false,attempted=false;
  Module._load=function(request,parent,isMain){
    const loaded=originalLoad.apply(this,arguments);
    if(request!=='electron'||attempted)return loaded;
    attempted=true;
    try {
      if(!loaded||!loaded.protocol||typeof loaded.protocol.handle!=='function')throw Error();
      const originalHandle=loaded.protocol.handle;
      loaded.protocol.handle=function(scheme,handler){
        if(scheme!=='app')return originalHandle.call(this,scheme,handler);
        log('protocol-wrapped');
        return originalHandle.call(this,scheme,async function(request){
          const response=await handler.apply(this,arguments);
          const resource=manifest.resources.find(item=>item.url===request.url);if(!resource)return response;
          try {
            if(request.signal?.aborted||response.status!==200||response.headers.has('content-encoding')||! /^(text|application)\/(javascript|ecmascript)(;|$)/i.test(response.headers.get('content-type')||'')){log('original','response',resource.id);return response;}
            let body=await response.clone().text();
            if(digest(body)!==resource.sourceSha256){log('original','source',resource.id);return response;}
            for(const replacement of resource.replacements){
              if(replacement.offset!==undefined){
                const at=replacement.offset;if(!Number.isSafeInteger(at)||at<0||body.slice(at,at+replacement.before.length)!==replacement.before)throw Error();
                body=body.slice(0,at)+replacement.after+body.slice(at+replacement.before.length);continue;
              }
              const start=body.indexOf(replacement.begin);
              if(start<0||body.indexOf(replacement.begin,start+1)!==-1)throw Error();
              const end=body.indexOf(replacement.end,start+replacement.begin.length);
              if(end<0)throw Error();
              const scope=body.slice(start,end);if(scope.split(replacement.before).length!==2)throw Error();
              body=body.slice(0,start)+scope.replace(replacement.before,replacement.after)+body.slice(end);
            }
            if(digest(body)!==resource.patchedSha256||request.signal?.aborted){log('original','patched',resource.id);return response;}
            const headers=new Headers(response.headers);headers.set('content-length',String(Buffer.byteLength(body,'utf8')));headers.set('etag','"'+resource.patchedSha256+'"');
            for(const name of ['content-md5','digest','content-digest','last-modified'])headers.delete(name);
            const result=new Response(body,{status:response.status,statusText:response.statusText,headers});log('patched',undefined,resource.id);return result;
          }catch{log('original','transform',resource.id);return response;}
        });
      };
      installed=true;log('hook-installed');
    }catch{log('disabled','protocol');}
    return loaded;
  };
  log('hook-loaded');
})();
`
export function prepareCodexSpeedMenu(options:CodexSpeedMenuPrepareOptions):CodexSpeedMenuHook|undefined {
  const proof=checked.get(options.inspection)
  if(!options.inspection.supported||!proof||proof.options.executable!==options.executable||!/^[A-Za-z0-9-]{8,128}$/.test(options.nonce))return
  const current=inspectCodexSpeedMenu(proof.options,proof.reader)
  if(!current.supported||current.fingerprint!==options.inspection.fingerprint)return
  let folder:string|undefined
  try{
    if(!isAbsolute(options.directory)||!isAbsolute(options.desktopDirectory))return
    privateDirectory(options.directory);privateDirectory(options.desktopDirectory)
    const base=join(options.desktopDirectory,'cml-speed-menu'),target=join(base,options.nonce)
    if(options.hookDirectory&&options.hookDirectory!==target)return
    if(!rawFS.existsSync(base))rawFS.mkdirSync(base,{mode:0o700})
    privateDirectory(base)
    rawFS.mkdirSync(target,{mode:0o700});folder=target
    const manifest=join(target,'manifest.json'),script=join(target,'hook.cjs'),statusLog=join(target,'status.jsonl')
    const enhancements=proof.options.enhancements??'speed',profile=proof.profile
    const profileForPrepare=profile
    const assetDigest=proof.reader.digest??hash
    const groups:Array<{id:string;url:string;source:string;sourceBody:string;replacements:readonly CodexSpeedReplacement[];patchedSha256:string}> = []
    const activeFeatures=proof.features??options.inspection.features??(enhancements==='speed'?['speed']:enhancements==='locale'?['locale']:['locale','speed'])
    const mainFeatures=activeFeatures.filter(feature=>!((feature==='locale'&&profile.separateLocaleResource)||(feature==='speed'&&profile.separateSpeedResources)||(feature==='ultra'&&profile.separateUltraResources)))
    const mainEnhancement:CodexSpeedMenuEnhancements=mainFeatures.includes('speed')&&mainFeatures.includes('locale')?'speed-locale':mainFeatures.includes('locale')?'locale':'speed'
    const mainReplacements=profile.replacements??replacementsFor(profileForPrepare,mainEnhancement)
    let mainSource=''
    if(mainReplacements.length){mainSource=proof.reader.archive(proof.rendererArchive??join(proof.options.application,'Contents','Resources','app.asar'),profile.asset,32*1024*1024).toString('utf8');groups.push({id:profile.asset,url:profile.url,source:profile.source,sourceBody:mainSource,replacements:mainReplacements,patchedSha256:assetDigest(patchSemantic(mainSource,mainReplacements))})}
    if(activeFeatures.includes('locale')&&profile.separateLocaleResource){const resource=profile.separateLocaleResource;groups.push({id:resource.id,url:resource.url,source:resource.source,sourceBody:resource.sourceBody,replacements:resource.replacements,patchedSha256:resource.patchedSha256})}
    if(activeFeatures.includes('speed')&&profile.separateSpeedResources)for(const resource of profile.separateSpeedResources)groups.push({id:resource.id,url:resource.url,source:resource.source,sourceBody:resource.sourceBody,replacements:resource.replacements,patchedSha256:resource.patchedSha256})
    if(activeFeatures.includes('ultra')&&profile.separateUltraResources)for(const resource of profile.separateUltraResources)groups.push({id:resource.id,url:resource.url,source:resource.source,sourceBody:resource.sourceBody,replacements:resource.replacements,patchedSha256:resource.patchedSha256})
    if(profile.forkResources)groups.push(...profile.forkResources)
    const grouped=new Map<string,{id:string;url:string;source:string;sourceBody:string;replacements:CodexSpeedReplacement[]}>()
    for(const group of groups){
      const current=grouped.get(group.id)??{id:group.id,url:group.url,source:group.source,sourceBody:group.sourceBody,replacements:[]}
      if(current.url!==group.url||current.source!==group.source||current.sourceBody!==group.sourceBody)throw new Error('duplicate resource identity')
      current.replacements.push(...group.replacements);grouped.set(group.id,current)
    }
    const resources=[...grouped.values()].map((group,index)=>{const body=Buffer.from(patchSemantic(group.sourceBody,group.replacements),'utf8'),patchedSha256=assetDigest(body),patchedBodyPath=profile.injection==='cdp'?join(target,'patched-'+index+'.js'):undefined;if(patchedBodyPath)atomicBytes(patchedBodyPath,body);return {id:group.id,url:group.url,sourceSha256:group.source,patchedSha256,replacements:group.replacements,...(patchedBodyPath?{patchedBodyPath,patchedBodySha256:assetDigest(body)}:{})}})
    const mainResourceId=groups.find(group=>group.id===profile.asset)?.id
    const resourceIdsByFeature=Object.fromEntries(activeFeatures.map(feature=>[feature,feature==='locale'&&profile.separateLocaleResource?[profile.separateLocaleResource.id]:feature==='speed'&&profile.separateSpeedResources?profile.separateSpeedResources.map(resource=>resource.id):feature==='ultra'&&profile.separateUltraResources?profile.separateUltraResources.map(resource=>resource.id):mainResourceId?[mainResourceId]:[]]))
    if(!resources.length)throw new Error('no compatibility resources')
    const scope={home:options.directory,desktopDirectory:options.desktopDirectory,executable:options.executable,nonce:options.nonce,enhancements,features:activeFeatures,resources,resourceIdsByFeature,url:resources[0].url,sourceSha256:resources[0].sourceSha256,patchedSha256:resources[0].patchedSha256,replacements:resources[0].replacements,replacementCount:resources[0].replacements.length,replacementsSha256:hash(JSON.stringify(resources[0].replacements)),...(resources[0].patchedBodyPath?{patchedBody:resources[0].patchedBodyPath,patchedBodySha256:resources[0].patchedBodySha256}:{})}
    const legacyResource=resources.length===1?resources[0]:undefined
    const manifestBody=JSON.stringify({version:2,...scope,fingerprint:current.fingerprint,...(legacyResource?{url:legacyResource.url,sourceSha256:legacyResource.sourceSha256,patchedSha256:legacyResource.patchedSha256,replacements:legacyResource.replacements,replacementCount:legacyResource.replacements.length,replacementsSha256:hash(JSON.stringify(legacyResource.replacements)),...(legacyResource.patchedBodyPath?{patchedBody:legacyResource.patchedBodyPath,patchedBodySha256:legacyResource.patchedBodySha256}:{})}:{})},null,2)+'\n'
    atomicFile(manifest,manifestBody);atomicFile(statusLog,'')
    const source=hookSource.replace('__EXPECTED__',JSON.stringify({...scope,manifest,statusLog,hookDirectory:target})).replace('__MANIFEST_DIGEST__',JSON.stringify(hash(manifestBody)))
    atomicFile(script,source)
    return {script,manifest,statusLog,transport:profile.injection,features:activeFeatures,resourceIdsByFeature,requiredModeByFeature:{...(profile.separateSpeedResources?{speed:'any' as const}:{}),...(profile.separateUltraResources?{ultra:'all' as const}:{})},manifestSha256:hash(manifestBody),...(resources[0].patchedBodyPath?{patchedBody:resources[0].patchedBodyPath}:{}),env:{CML_CODEX_SPEED_MENU_MANIFEST:manifest,CML_CODEX_SPEED_MENU_LOG:statusLog}}
  }catch{
    if(folder)try{privateDirectory(folder);rawFS.rmSync(folder,{recursive:true,force:true})}catch{/* Never follow a replaced directory. */}
    return
  }
}
const reasons:Record<string,string>={scope:'启动参数未生效',manifest:'适配文件已变化',protocol:'当前客户端的加载方式尚未适配',response:'客户端页面加载异常',source:'客户端更新后需重新适配',patched:'适配文件校验失败',transform:'页面适配失败',cdp:'CDP 调试通道未建立',cdpResponse:'CDP 页面拦截失败'}
export function readCodexSpeedMenuStatus(scope:CodexSpeedMenuStatusScope,now=Date.now()):CodexSpeedMenuStatus {
  const feature=scope.feature==='ultra'?'Ultra 推理菜单':scope.feature==='locale'||scope.enhancements==='locale'?'页面翻译':scope.enhancements==='speed-locale'?'页面翻译和普通 / Fast 菜单':'普通 / Fast 菜单'
  const fallback=(reason?:string):CodexSpeedMenuStatus=>({state:'fallback',reason:`${feature}未加载${reason?'（'+reason+'）':''}，请重启实例后再试`})
  try{
    const lines=boundedFile(scope.statusLog,128*1024).toString('utf8').trim().split('\n')
    let result:CodexSpeedMenuStatus={state:'pending',reason:'等待客户端加载界面'}
    let resourceLoaded=false
    const latestResourceStatus=new Map<string,{kind:string;reason?:string}>()
    for(const line of lines){
      let value:any;try{value=JSON.parse(line)}catch{continue}
      if(value?.nonce!==scope.nonce||value?.executable!==scope.executable||value?.directory!==scope.directory)continue
      if(scope.pid!==undefined&&value.pid!==scope.pid)continue
      // Older logs lack thread metadata; known Worker records never represent
      // the main process's resource handler, even when their PID is identical.
      if((value.mainThread!==undefined&&value.mainThread!==true)||(value.threadId!==undefined&&value.threadId!==0))continue
      const reason=typeof value.reason==='string'&&Object.hasOwn(reasons,value.reason)?reasons[value.reason]:undefined
      // Early CDP builds wrote the resource path into `reason` for successful
      // responses. Accept it only when it exactly matches this feature's
      // manifest scope so already-running instances recover without restart.
      const legacyResourceId=value.kind==='patched'&&scope.requiredResourceIds?.includes(value.reason)?value.reason:undefined
      const resourceId=typeof value.resourceId==='string'?value.resourceId:legacyResourceId
      if(resourceId)latestResourceStatus.set(resourceId,{kind:value.kind,reason})
      // An aborted preload does not uninstall a handler that already served a
      // resource. The latest resource result takes precedence over startup
      // diagnostics; a later real original response still downgrades active.
      // `any` mode (inlined duplicate copies, e.g. the rspack service-tier UI
      // replicated across chunks): exactly one copy is ever requested at
      // runtime, so a single patched copy means the feature is live and the
      // never-loaded duplicates must not hold it in pending. The final
      // reconciliation below is authoritative; keep per-line results coarse.
      const anyMode=scope.requiredMode==='any'
      if(value.kind==='patched'){
        resourceLoaded=true
        const required=scope.requiredResourceIds??[]
        const satisfied=anyMode?required.some(id=>latestResourceStatus.get(id)?.kind==='patched'):required.every(id=>latestResourceStatus.get(id)?.kind==='patched')
        result=required.length>0&&!satisfied?{state:'pending',reason:'正在加载客户端界面资源'}:{state:'active'}
      }
      else if(value.kind==='original'){
        resourceLoaded=true
        // In any-of mode a single unpatched duplicate is not failure while
        // another copy still serves patched; let the reconciliation decide.
        if(!anyMode&&(!value.resourceId||!scope.requiredResourceIds?.length||scope.requiredResourceIds.includes(value.resourceId)))result=fallback(reason)
      }
      else if(value.kind==='disabled'&&!resourceLoaded)result=fallback(reason)
    }
    const required=scope.requiredResourceIds??[]
    const anyMode=scope.requiredMode==='any'
    if(required.length&&(anyMode||result.state!=='fallback')){
      const anyPatched=required.some(id=>latestResourceStatus.get(id)?.kind==='patched')
      if(anyMode){
        // The loaded copy is patched → active, regardless of the dead duplicates.
        const anyOriginal=required.some(id=>latestResourceStatus.get(id)?.kind==='original')
        result=anyPatched?{state:'active'}:anyOriginal?fallback(required.map(id=>latestResourceStatus.get(id)).find(item=>item?.kind==='original')?.reason):{state:'pending',reason:'正在加载客户端界面资源'}
      }else{
        const failed=required.map(id=>latestResourceStatus.get(id)).find(item=>item?.kind==='original')
        if(failed)result=fallback(failed.reason)
        else if(required.every(id=>latestResourceStatus.get(id)?.kind==='patched'))result={state:'active'}
        else result={state:'pending',reason:'正在加载客户端界面资源'}
      }
    }
    if(result.state==='pending'&&now-rawFS.lstatSync(scope.statusLog).birthtimeMs>20000)return fallback()
    return result
  }catch{return fallback('无法读取加载状态')}
}
