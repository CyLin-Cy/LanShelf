/* server.js 的分区表 (2026-12-10).

   这份表是**唯一真源**: gen-anchors.mjs 用它决定锚点插在哪, gen-map.mjs 用它决定
   每个函数归到哪个分区. 两处各写一份必然漂移, 所以抽出来共享.

   为什么需要它: server.js 有 402 个顶层函数, 物理顺序与逻辑分区**不一致** --
   例如 writeFileAtomic 逻辑上属 utilities, 物理上却排在 ffmpeg 家族之后.
   所以"按锚点区间划分归属"是错的 (会把它算进 ffmpeg 区), 只能按函数名精确匹配.

   表的顺序有意义: 一个函数只归**第一个**命中的分区. 改顺序会改变归属, 别随手调.
   ================================================================================ */
const SECTIONS = [
  /* ffmpeg 家族 (2026-12-10 补): 原来漏了这一族 12 个函数, 它们集中在 486-725 行,
     是"这个进程能不能转封装 / 用哪个编码器"的全部判据. 单列一区, 不塞进 utilities --
     因为它们的共同点是"探测外部能力", 与 utilities 那些纯函数不是一回事. */
  { name: 'ffmpeg 探测与编码器', match: /^(normFfmpegEnv|ffmpegCandidates|ffmpegPath|ffmpegEncoderAvailable|aacFastCoderAvailable|hwProbeKey|hwProbeEncoder|ffmpegEncoderStatus|resolutionBucket|hwEncoderPreflight|resetFfmpeg|isNativeVideoExt)$/ },
  { name: 'utilities', match: /^(dirWritable|localAppDataDir|isProgramFilesDir|portableFlagState|baseDirOnRemovableVolume|dimsInlineWanted|isSysDirName|log|diag|diagWrite|diagRotate|stampNow|flatArgs|noteReqStat|reqStatsSnapshot|excCountInWindow|noteServerError|noteReqOk|which|warnOnce|writeFileAtomic|kindOf|normRelKey|samePath|clampInt|fmtBytes|normDir|sha256Hex|b64|unb64|hmacHex|hmacB64|xorBuf|cookieValue|mimeOf|mapLimit|sortEntries|lanUrls)$/ },
  { name: 'utilities: 图片元数据', match: /^(exifOrientation|parseImageSize|readImageSize|readImageSizeCached)$/ },
  { name: 'utilities: Range / HTTP 响应', match: /^(etagOf|parseRanges|serveRaw|markPhase|sendJson|sendError|clientIp|isLocalRequest|requireLocalPage|isLocalPageRequest|readJsonBody)$/ },
  { name: 'utilities: 主题', match: /^(themeResolve|normalizeThemeCfg|writeThemeCfgFile|readThemeCfgFile|getThemeCfg|setThemeCfg|themePrefFor|themeInfoFor)$/ },
  { name: 'utilities: 错误页与登录页', match: /^(errPageHead|wantsHtml|loginPageHtml|sendAuthRequired|sendConfigBroken|sendNoAccount|sendTooManyAuth)$/ },

  { name: '文件夹(根目录)配置', match: /^(normalizeUsers|normalizeOverrides|validOverrideKey|writeRootsFile|readRootsFile|normalizeRoots|getBrowseOpts|setBrowseOpts|normalizeHidden|relInRoot|isHiddenUnder|readDriveVolumes|driveVolumes|driveDisplayName|listDrives|getRoots|getOverrides|setRootsSorted|underRoot|rootFor|realRoot|resolvePathUnfiltered|resolvePath|toRel|rootCmpKey|rootsCoveredByIndex)$/ },
  { name: '共享文件夹的用户权限', match: /^(rootsFor|overrideFor|canAccessOne|canAccess|logDenied)$/ },

  { name: '登录与用户', match: /^(normRole|hashPassword|scramFromK|makeUserRecord|writeUsersFile|readUsersFile|getUsers|reloadUsers|publicUsers|findUser|ensureLocalToken|writeTokenFile|pbkdf2Async|verifyUser|checkAuth)$/ },
  { name: '限速', match: /^(authBackoffMs|noteAuthFail|clearAuthFail)$/ },
  { name: '会话 (内容通道)', match: /^(contentCookie|contentSweep|createContentSession|contentSessionFrom|dropContentSession|dropUserSessions|findSessionByPub)$/ },
  { name: '审计', match: /^(adminAudit|auditTs|auditFmt|adminRedactLog)$/ },
  { name: '入口判据 (Host / Origin / 本机)', match: /^(hostAllowAddresses|adminHostNames|isAdminHostAllowed|isAdminOriginOk|isLocalRequest|requireLocalPage)$/ },

  { name: '远程管理员通道: 配置与权限', match: /^(normAdminPerms|normPermLog|clampAdminNum|normUiUnits|readAdminCfg|normUserPerms|permListDelta|adminCfgDiff|getAdminCfg|writeAdminCfg|adminSecretKey|adminDecoy|lookupUserPerms|admPerm)$/ },
  { name: '远程管理员通道: 登录协议', match: /^(adminAuthMessage|adminWaitMs|noteAdminFail|clearAdminFail|adminChallenge|adminLoginVerify|requireAdmin|requireAdminInner|sendAdminDenied|handleAdminApi)$/ },
  { name: '远程管理员通道: 会话与失效信号', match: /^(adminSweep|createAdminSession|adminSessionFrom|syncAdminStillValid|syncCloseClient|broadcastInvalidate|handleSyncEvents)$/ },

  { name: '搜索索引 (含 Everything 加速)', match: /^(normalizeSearchCfg|writeSearchCfgFile|readSearchCfgFile|getSearchCfg|setSearchCfg|applySearchCfgChange|searchCfgEffective|searchEngineMode|searchReady|resyncSearchEngine|idxKey|readIdxSidecar|writeIdxSidecar|readIdxMeta|applyIdxMeta|loadSearchIdx|dropSearchIdxFiles|saveSearchIdx|ensureSearchIdxLoaded|idxNoteDir|startSearchScan|abortSearchScan|scheduleSearchRebuild|armSearchRebuildTimer|searchIdxFresh|searchIndexed|searchEntryFromIndex|indexStat|reindexSearch|deleteSearchIdx|searchViaEverything|evCheckDll|evNoteOk|evNoteFail|evFallbackNote|evScheduleRestart|evInterrupt|startEverything|evAsk|evProbe|evApplyProbe|evVersionText|evStatus|evStateSignature|evBroadcastIfChanged)$/ },

  { name: '缩略图缓存位置与自动清理', match: /^(normalizeThumbCfg|writeThumbCfgFile|readThumbCfgFile|getThumbCfg|setThumbCfg|dirHasCache|prevSafe|invalidatePrevStat|prevStatCached|cacheDir|ensureCacheRoot|cacheFreeBytes|collectPrevFiles|prevCopyBytes|runPrevMove|startPrevMove|cacheStat|invalidateCacheStat|cacheStatCached|dropEmptyShards|clearCache|expiredCache|cleanOldThumbs|sweepCacheTmps|sweepSubOrphans|sweepOwnCacheTmps)$/ },

  { name: '缩略图: 封面', match: /^(normalizeCovers|writeCoversFile|readCoversFile|getCovers|coverPrefixHit|findCover|putCoverCache|coverCached|withCoverDims|coverFromCache|coverCacheStat)$/ },
  { name: '缩略图: 缓存路径与并发闸', match: /^(isCacheMediaDir|cacheMedia|shardOf|shard2Of|cacheFilePath|normalizePathKey|findCachedThumb|walkCacheFiles|eachCacheFile|withGenSlot|pump|withPlaySlot|pumpPlay|collectCacheKeys|purgeCacheBucket|purgeVideoThumbs|cacheTmpName|writeCacheMeta|readCacheEngine)$/ },
  { name: '缩略图: 生成', match: /^(thumbSourceMaxMB|thumbBrowseInfo|runChild|runPsThumb|runFfmpegOnce|thumbWritten|runFfmpegThumb|ensureThumb|thumbFormatName|clientWantsWebp|defaultThumbFormat|effectiveThumbFormat|runSharpThumb|withSharpTimeout|runImageThumb|sharpCapableExt|legacyThumbUsable|resetLegacyUsable|clearThumbFailures|imageThumbsInfo)$/ },
  { name: '缩略图: 图片引擎 (sharp / 兜底)', match: /^(sharpCandidates|loadSharpFrom|isSharpLike|canLoadSharpFrom|sharpActivePath|detectSharp|resetSharp|imageEngine|imageEngineFor)$/ },

  { name: '列表', match: /^(entryKindOf|listSingle|listRecursive|makeEntry|syncBroadcastForFile|listRoots)$/ },
  /* 目录缓存三件套 (listCacheKey/Get/Put) 与 listEtag 在 SECTIONS 前部已被
     "缩略图: 生成" 那一行顺带收走了 -- 那是归类表的顺序问题, 不是漏项.
     这里显式列出只为在报告里保留这个分区名; 若列表为空, 报告会标 "空", 不会插锚点. */
  { name: '列表: 目录缓存', match: /^(listCacheKey|listCacheGet|listCachePut|listEtag)$/ },

  { name: '播放用转封装', match: /^(trimPlayCache|playFingerprint|playTarget|touchPlayCache|playCacheHit|ffprobePath|probeMissRecently|noteProbeMiss|evictOldest|probeDurationSec|probeVideoDims|makePlayProgress|rmRetry|convertPlayable|ensurePlayable|notePlayDone|playJobsSnapshot|playQueueInfo|runningBlocking|playStatus|findPlayJob|cancelPlayJob|playReason|playPlan|probeAudioInfo|forgetAudioInfo|clampAudioIdx|outPlayable|rawPlayable|probeSubInfo|forgetSubInfo|subInfoKey)$/ },

  { name: '字幕', match: /^(subCacheDir|subCachePaths|normStem|tokenPrefixMatch|safeStem|langTag|isStrictUtf8|readTextSmart|srtToVtt|vttNormalize|extSubCachePaths|probeExtSubs|checkExtSub|assToVtt|extractExtSubtitle|readSubCache|extractSubtitle|subToVtt)$/ },

  { name: 'MPEG-TS 探测', match: /^(readChunkSync|parseTsChunk|probeTs|tsToMp4)$/ },
  { name: 'MP4 box 解析', match: /^(findBox|mp4TopBox|probeMp4|boxAt|seekBox|parseTkhdDims|readTkhdDimensions|mp4AvcProfile|mp4Tracks|videoTrackOk|badAvcProfile|mp4CodecsOk)$/ },
  { name: 'Matroska / WebM', match: /^(ebmlId|ebmlSize|eachEbml|mkvCodecId|mkvElement|mkvSeekIndex|mkvSeekTarget|mkvFastElement|mkvInfoDuration|mkvFindTracks|mkvTrackSpots|readEbmlUint|mkvHeaderDuration|mkvReadTracks|mkvTracks|probeMkv|mediaTracks)$/ },
  { name: 'raw files: 时长探测', match: /^(riffDuration|asfDuration|flvDuration|probeHeaderOnly|probeFile)$/ },

  { name: 'raw files: 直链签名', match: /^(fileTokenSecret|fileTokenTag|fileToken|fileTokenOk)$/ },
  { name: 'raw files: 静态文件', match: /^(readStaticCached|serveIndex|serveSettings|serveStatic|acceptGzip|staticGz|derivedDocGet|derivedDocPut)$/ },

  { name: '路由', match: /^(handle|handleContentLogin|beginShutdown)$/ },
  { name: '初始化', match: /^(consoleSupportsUtf8|main)$/ },
];

export { SECTIONS };
