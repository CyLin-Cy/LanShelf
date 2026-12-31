# PROJECT-MAP

本文件由 `tools/dev/gen-map.mjs` 生成, 不要手改. 分区表在 `tools/dev/sections.mjs`.

**只给分区与函数名, 不给行号.** 代码一动行号就全错, 找的时候 grep 名字.

定位方法: 从下面的分区表里找到候选函数名 -> `grep -n "function 名字" server.js`.

## server.js

`server.js` 共 9932 行, 441 个顶层函数, 34 个分区.

归属来自 `tools/dev/sections.mjs` 的函数名精确匹配 (365/441 已归类).

> 注意: 函数在文件里的**物理顺序与分区不一致** (例如 `writeFileAtomic` 属 utilities,
> 但物理位置排在 ffmpeg 家族之后). 所以下表是"逻辑归属", 不是"物理边界".
> 代码里那 34 个 `/* ==== 名字 ==== */` 锚点只是路标, 用来在文件里跳着找. 

| 分区 | 函数数 | 函数 |
| --- | --- | --- |
| ffmpeg 探测与编码器 | 11 | `normFfmpegEnv` `ffmpegCandidates` `ffmpegPath` `aacFastCoderAvailable` `hwProbeKey` `hwProbeEncoder` `ffmpegEncoderStatus` `resolutionBucket` `hwEncoderPreflight` `resetFfmpeg` `isNativeVideoExt` |
| utilities | 34 | `dirWritable` `localAppDataDir` `isProgramFilesDir` `portableFlagState` `baseDirOnRemovableVolume` `isSysDirName` `stampNow` `log` `diag` `which` `warnOnce` `samePath` `writeFileAtomic` `kindOf` `normRelKey` `sha256Hex` `b64` `unb64` `hmacHex` `hmacB64` `xorBuf` `cookieValue` `mimeOf` `mapLimit` `clampInt` `sortEntries` `fmtBytes` `normDir` `noteReqStat` `reqStatsSnapshot` `lanUrls` `excCountInWindow` `noteServerError` `noteReqOk` |
| utilities: 图片元数据 | 4 | `exifOrientation` `parseImageSize` `readImageSize` `readImageSizeCached` |
| utilities: Range / HTTP 响应 | 11 | `etagOf` `parseRanges` `serveRaw` `markPhase` `sendJson` `sendError` `clientIp` `isLocalRequest` `requireLocalPage` `isLocalPageRequest` `readJsonBody` |
| utilities: 主题 | 7 | `normalizeThemeCfg` `writeThemeCfgFile` `readThemeCfgFile` `getThemeCfg` `setThemeCfg` `themePrefFor` `themeInfoFor` |
| utilities: 错误页与登录页 | 7 | `errPageHead` `wantsHtml` `loginPageHtml` `sendAuthRequired` `sendConfigBroken` `sendNoAccount` `sendTooManyAuth` |
| 文件夹(根目录)配置 | 26 | `normalizeUsers` `normalizeOverrides` `validOverrideKey` `writeRootsFile` `readRootsFile` `normalizeRoots` `getBrowseOpts` `setBrowseOpts` `normalizeHidden` `relInRoot` `isHiddenUnder` `readDriveVolumes` `driveVolumes` `driveDisplayName` `listDrives` `getRoots` `getOverrides` `setRootsSorted` `underRoot` `rootFor` `realRoot` `resolvePathUnfiltered` `resolvePath` `toRel` `rootsCoveredByIndex` `rootCmpKey` |
| 共享文件夹的用户权限 | 5 | `rootsFor` `overrideFor` `canAccessOne` `canAccess` `logDenied` |
| 登录与用户 | 15 | `normRole` `hashPassword` `scramFromK` `makeUserRecord` `writeUsersFile` `readUsersFile` `getUsers` `reloadUsers` `publicUsers` `findUser` `ensureLocalToken` `writeTokenFile` `pbkdf2Async` `verifyUser` `checkAuth` |
| 限速 | 3 | `authBackoffMs` `noteAuthFail` `clearAuthFail` |
| 会话 (内容通道) | 0 | (空) |
| 审计 | 4 | `adminAudit` `auditTs` `auditFmt` `adminRedactLog` |
| 入口判据 (Host / Origin / 本机) | 4 | `hostAllowAddresses` `adminHostNames` `isAdminHostAllowed` `isAdminOriginOk` |
| 远程管理员通道: 配置与权限 | 14 | `normAdminPerms` `normPermLog` `clampAdminNum` `normUiUnits` `readAdminCfg` `normUserPerms` `permListDelta` `adminCfgDiff` `getAdminCfg` `writeAdminCfg` `adminSecretKey` `adminDecoy` `admPerm` `lookupUserPerms` |
| 远程管理员通道: 登录协议 | 10 | `adminAuthMessage` `adminWaitMs` `noteAdminFail` `clearAdminFail` `requireAdmin` `requireAdminInner` `sendAdminDenied` `adminChallenge` `adminLoginVerify` `handleAdminApi` |
| 远程管理员通道: 会话与失效信号 | 4 | `syncAdminStillValid` `syncCloseClient` `broadcastInvalidate` `handleSyncEvents` |
| 搜索索引 (含 Everything 加速) | 45 | `normalizeSearchCfg` `writeSearchCfgFile` `readSearchCfgFile` `getSearchCfg` `setSearchCfg` `applySearchCfgChange` `searchCfgEffective` `searchEngineMode` `searchReady` `resyncSearchEngine` `idxKey` `readIdxSidecar` `writeIdxSidecar` `readIdxMeta` `applyIdxMeta` `loadSearchIdx` `dropSearchIdxFiles` `saveSearchIdx` `ensureSearchIdxLoaded` `idxNoteDir` `startSearchScan` `abortSearchScan` `scheduleSearchRebuild` `searchIdxFresh` `searchIndexed` `reindexSearch` `deleteSearchIdx` `armSearchRebuildTimer` `evCheckDll` `evNoteOk` `evNoteFail` `evFallbackNote` `evScheduleRestart` `evInterrupt` `startEverything` `evAsk` `evProbe` `evApplyProbe` `evVersionText` `evStatus` `evStateSignature` `evBroadcastIfChanged` `searchViaEverything` `searchEntryFromIndex` `indexStat` |
| 缩略图缓存位置与自动清理 | 24 | `ensureCacheRoot` `cacheFreeBytes` `collectPrevFiles` `prevCopyBytes` `runPrevMove` `startPrevMove` `normalizeThumbCfg` `writeThumbCfgFile` `readThumbCfgFile` `getThumbCfg` `setThumbCfg` `dirHasCache` `prevSafe` `invalidatePrevStat` `prevStatCached` `cacheDir` `cacheStat` `invalidateCacheStat` `cacheStatCached` `dropEmptyShards` `clearCache` `sweepCacheTmps` `sweepSubOrphans` `sweepOwnCacheTmps` |
| 缩略图: 封面 | 11 | `normalizeCovers` `writeCoversFile` `readCoversFile` `getCovers` `coverPrefixHit` `findCover` `putCoverCache` `coverCached` `withCoverDims` `coverFromCache` `coverCacheStat` |
| 缩略图: 缓存路径与并发闸 | 7 | `isCacheMediaDir` `cacheMedia` `walkCacheFiles` `eachCacheFile` `collectCacheKeys` `purgeCacheBucket` `purgeVideoThumbs` |
| 缩略图: 生成 | 20 | `ensureThumb` `runChild` `runPsThumb` `thumbFormatName` `clientWantsWebp` `defaultThumbFormat` `effectiveThumbFormat` `runSharpThumb` `withSharpTimeout` `runImageThumb` `sharpCapableExt` `legacyThumbUsable` `resetLegacyUsable` `clearThumbFailures` `imageThumbsInfo` `thumbSourceMaxMB` `thumbBrowseInfo` `runFfmpegOnce` `thumbWritten` `runFfmpegThumb` |
| 缩略图: 图片引擎 (sharp / 兜底) | 9 | `sharpCandidates` `loadSharpFrom` `isSharpLike` `canLoadSharpFrom` `sharpActivePath` `detectSharp` `resetSharp` `imageEngine` `imageEngineFor` |
| 列表 | 6 | `makeEntry` `syncBroadcastForFile` `entryKindOf` `listSingle` `listRecursive` `listRoots` |
| 列表: 目录缓存 | 4 | `listCacheKey` `listCacheGet` `listCachePut` `listEtag` |
| 播放用转封装 | 28 | `notePlayDone` `playJobsSnapshot` `trimPlayCache` `playFingerprint` `playTarget` `touchPlayCache` `playCacheHit` `makePlayProgress` `convertPlayable` `ensurePlayable` `playStatus` `playReason` `playPlan` `ffprobePath` `probeMissRecently` `noteProbeMiss` `evictOldest` `probeDurationSec` `probeVideoDims` `rmRetry` `probeSubInfo` `subInfoKey` `forgetSubInfo` `rawPlayable` `probeAudioInfo` `forgetAudioInfo` `clampAudioIdx` `outPlayable` |
| 字幕 | 18 | `subCacheDir` `subCachePaths` `normStem` `tokenPrefixMatch` `safeStem` `langTag` `isStrictUtf8` `readTextSmart` `srtToVtt` `vttNormalize` `extSubCachePaths` `assToVtt` `extractExtSubtitle` `readSubCache` `extractSubtitle` `subToVtt` `probeExtSubs` `checkExtSub` |
| MPEG-TS 探测 | 4 | `readChunkSync` `parseTsChunk` `tsToMp4` `probeTs` |
| MP4 box 解析 | 11 | `findBox` `mp4TopBox` `probeMp4` `boxAt` `seekBox` `readTkhdDimensions` `mp4AvcProfile` `mp4Tracks` `videoTrackOk` `badAvcProfile` `mp4CodecsOk` |
| Matroska / WebM | 1 | `mediaTracks` |
| raw files: 时长探测 | 2 | `probeHeaderOnly` `probeFile` |
| raw files: 直链签名 | 4 | `fileTokenSecret` `fileTokenTag` `fileToken` `fileTokenOk` |
| raw files: 静态文件 | 8 | `acceptGzip` `staticGz` `derivedDocGet` `derivedDocPut` `readStaticCached` `serveIndex` `serveSettings` `serveStatic` |
| 路由 | 2 | `handleContentLogin` `handle` |
| 初始化 | 2 | `consoleSupportsUtf8` `main` |
| (未归类) | 76 | `canonicalDataDirKey` `instanceLockPipeName` `probeInstanceLockHolder` `acquireInstanceLock` `anyAutoOn` `exitAfterLogFlush` `cleanLogText` `redactLogSecrets` `sanitizeReqUrlForLog` `winPathNorm` `isDriveAbsoluteLocal` `pathUnder` `toolTempRoots` `toolTrustedRoots` `canonicalToolPath` `inspectSharpCandidate` `inspectFfmpegCandidate` `verifyFfmpegExe` `updateBrowseOpts` `updateRootsCfg` `normRelPath` `relFromReal` `rootForReal` `canAccessReal` `resolveCandidate` `resolvePathUnfilteredAsync` `resolvePathAsync` `userKeyEpoch` `updateAdminCfg` `normAdminName` `rateLimitName` `auditHealthInfo` `appendAuditRaw` `scheduleAuditRetry` `flushAuditRetry` `adminAuditStrict` `auditToolPath` `isLoopbackIp` `verifyLocalToken` `evaluateSource` `isTrustedLocalSource` `resolvePrincipal` `isDocumentRoutePath` `persistCfgOrThrow` `updateSearchCfg` `getSearchSvc` `sSt` `updateCovers` `activeReadKey` `isActiveRead` `incActiveRead` `decActiveRead` `updateThumbCfg` `effectiveCapMode` `effectiveCapLimit` `readCapState` `eventLoopStats` `memoryStats` `getThumbSvc` `autoCutoffMs` `planTrim` `applyTrim` `admitPlay` `playAdmissionError` `getPlaySvc` `getLastTranscode` `getSubSvc` `mp4AudioChannels` `mp4AacChannels` `parseAscChannels` `rawContentPolicy` `contentDispositionName` `sendMethodNotAllowed` `sendCfgSaveError` `validateHostShell` `validateHostShellOnce` |

### 代码里的锚点路标

这 32 个锚点按文件顺序排列, 用来快速跳到某一段附近.
它们**不划边界** -- 两个锚点之间的函数可能属于不同分区.

- `/* ==== utilities ==== */`
- `/* ==== Q-04 日志与审计脱敏 ==== */`
- `/* ==== Q-02 工具路径可信策略 ==== */`
- `/* ==== ffmpeg 探测与编码器 ==== */`
- `/* ==== 文件夹(根目录)配置 ==== */`
- `/* ==== 共享文件夹的用户权限 ==== */`
- `/* ==== 登录与用户 ==== */`
- `/* ==== 缩略图缓存位置与自动清理 ==== */`
- `/* ==== 限速 ==== */`
- `/* ==== 远程管理员通道: 配置与权限 ==== */`
- `/* ==== 远程管理员通道: 登录协议 ==== */`
- `/* ==== 审计 ==== */`
- `/* ==== 入口判据 (Host / Origin / 本机) ==== */`
- `/* ==== utilities: 主题 ==== */`
- `/* ==== utilities: 错误页与登录页 ==== */`
- `/* ==== utilities: 图片元数据 ==== */`
- `/* ==== 列表 ==== */`
- `/* ==== 搜索索引 (含 Everything 加速) ==== */`
- `/* ==== 缩略图: 封面 ==== */`
- `/* ==== 列表: 目录缓存 ==== */`
- `/* ==== 缩略图: 缓存路径与并发闸 ==== */`
- `/* ==== 缩略图: 生成 ==== */`
- `/* ==== 缩略图: 图片引擎 (sharp / 兜底) ==== */`
- `/* ==== 字幕 ==== */`
- `/* ==== MPEG-TS 探测 ==== */`
- `/* ==== MP4 box 解析 ==== */`
- `/* ==== raw files: 时长探测 ==== */`
- `/* ==== utilities: Range / HTTP 响应 ==== */`
- `/* ==== raw files: 直链签名 ==== */`
- `/* ==== 路由 ==== */`
- `/* ==== raw files: 静态文件 ==== */`
- `/* ==== 初始化 ==== */`

## public/index.html

`public/index.html` 共 26312 行, 922 个函数, 122 个分区 (含文件头).

这里的归属按锚点区间算 -- index.html 的锚点是逐段写的, 物理顺序与逻辑分区基本一致.

| 分区 | 函数数 | 函数 |
| --- | --- | --- |
| (文件头) | 1 | `themeResolve` |
| pure helpers */ | 33 | `pad2` `formatTime` `formatAriaTime` `mapDragToDelta` `seekableRanges` `clampSeekTarget` `applySeekPreview` `gestureStep` `detectPlayerMode` `finiteOr` `hasValue` `videoContentRect` `subtitleGeometry` `normalizeSubPos` `stepSubPos` `normalizeSubFont` `stepSubFont` `subtitleFontPx` `shouldAutoHide` `resolveVisible` `resolveStage` `isHevcCodec` `probeHevcDecode` `silentVideoFailure` `normalizeMode` `readStoredMode` `writeStoredMode` `randInt` `shuffleCopy` `shuffleReset` `shuffleNext` `videoQueueIndices` `modeMenuHtml` |
| controller */ | 3 | `createController` `now` `buildDom` |
| visibility ---- */ | 12 | `snapshot` `inChromeFocus` `setInert` `fullscreenActive` `videoFsOn` `applyChrome` `syncVisible` `clearHideTimer` `scheduleHide` `showControls` `toggleControls` `hideControls` |
| playback mode selector ---- */ | 10 | `modeMeta` `renderModeButton` `syncModePanelSelection` `applyMode` `focusModeItem` `placeModeMenu` `openModeMenu` `closeModeMenu` `toggleModeMenu` `setAutoNext` |
| HUD ---- */ | 4 | `hideHudNow` `paintHud` `showPreview` `fadeHud` |
| UI sync ---- */ | 7 | `updatePlayUi` `updateMuteUi` `updateFsUi` `updateBuffer` `updateProgress` `startRaf` `stopRaf` |
| media events ---- */ | 13 | `onPlay` `onPause` `onEnded` `onPlaying` `onWaiting` `onReady` `onMeta` `onTime` `onProgress` `onSeek` `onVolume` `onError` `onEmptied` |
| commands ---- */ | 4 | `togglePlay` `toggleMute` `seekTo` `seekBy` |
| fullscreen ---- */ | 7 | `fsElement` `isFullscreenLike` `enterPseudoFs` `exitPseudoFs` `onFsChange` `toggleFullscreen` `refreshLayout` |
| video gestures ---- */ | 7 | `rectOfVideo` `onVideoPointerDown` `onVideoPointerMove` `onVideoPointerUp` `onVideoPointerCancel` `onVideoClick` `handleVideoTap` |
| progress slider ---- */ | 8 | `ratioAt` `targetAt` `paintDragPreview` `onProgDown` `onProgMove` `onProgUp` `onProgCancel` `onProgKey` |
| bind / unbind ---- */ | 4 | `resetState` `bind` `unbind` `setEnabled` |
| mount ---- */ | 5 | `mount` `destroy` `reset` `setVideoKind` `onViewerClose` |
| 滚动位置记忆 + 右下角"回到顶部"按钮 */ | 9 | `readScrollMap` `scrollKey` `rememberScroll` `recallScroll` `applyScroll` `setFab` `scrollToTop` `goUp` `thumbSrcset` |
| 浏览图源:图片卡片/列表取缩略图还是原图 | 2 | `useThumbFor` `listImageThumb` |
| 缩略图禁令(手机端):via 之类的国产浏览器会自己拦截长按 <img> | 1 | `setCoverBg` |
| 手机端缩略图的唯一入口:thumbBgUrl / thumbBox | 4 | `thumbBgUrl` `thumbBox` `cardImageThumb` `gridCardWidth` |
| data */ | 2 | `load` `sortedFiltered` |
| render */ | 5 | `renderCrumbs` `syncCrumbBar` `syncCrumbFade` `setStatus` `tallyHtml` |
| 网格"窗口化"渲染(只看得到的那几行) | 12 | `resetGridState` `mainContentWidth` `measureCardGrid` `gridCardOuterHtml` `wireGridCard` `gridCardNode` `paintGridWindow` `paintGridReuse` `relayoutGridQuick` `listMetricsFresh` `quickRelayout` `renderGridWindow` |
| 列表"窗口化" | 3 | `resetListState` `measureListRows` `listRowHtml` |
| 文件夹封面的"按需找"(见服务端 coverCache 那段) | 5 | `coverPending` `queueCover` `pumpCovers` `applyCover` `observeCovers` |
| 视频缩略图:滚到可见才铺背景(手机端) | 3 | `pumpVideoThumbs` `cancelVideoThumbs` `observeVideoThumbs` |
| 缩略图预取(item 6) | 19 | `queuePrefetch` `pumpPrefetch` `cancelListMedia` `cancelPrefetch` `observePrefetch` `wireRow` `paintListWindow` `renderListWindow` `render` `coverMedia` `vthumbSrc` `vthumbTag` `vthumbHtml` `coverFallback` `listThumbW` `listIcon` `listSub` `cardHtml` `iconSpan` |
| 惰性补图片尺寸:服务端列目录时可能来不及读完(大目录), | 9 | `queueDim` `pumpDims` `resetDims` `queueDur` `pumpDur` `observeDims` `hydrateVideos` `wireVthumb` `startVthumb` |
| .ts 兜底:浏览器自己的 MSE 直接吃 MPEG-TS | 3 | `isTs` `tsMime` `tsAppendOnce` |
| .ts 卡片封面:轻量 MSE,最多同时做 2 张 | 9 | `tsCoverCacheGet` `tsCoverCacheTrim` `tsCoverCapture` `queueTsCover` `tsCoverDone` `clearTsCovers` `pumpTsCovers` `tsCoverFail` `runTsCover` |
| opening */ | 1 | `open` |
| viewer */ | 1 | `revokeViewerBlob` |
| 灯箱"下载"按钮 | 2 | `getDlAnchor` `handleDownload` |
| 灯箱预加载(Phase 1:图片) | 19 | `vprePlan` `vpreSaveData` `vpreKeepable` `vpreAllowed` `vpreWarm` `vprePump` `vpreKick` `vpreTake` `vphPick` `vphMode` `cardThumbSrc` `vpreReset` `setViewerControls` `setConvertBar` `convertBarOff` `adoptStatusCard` `paintStatusCard` `refreshConvertPos` `placeViewerToast` |
| 转封装任务状态条 | 6 | `expectJobSoon` `playClientId` `openRel` `bgNow` `jobKindWord` `convertWord` |
| #bgChip: 收起态圆形 + 展开态后台任务面板 (T-20261228-07 / 08) | 20 | `bgcPrefersCollapsed` `bgcSaveCollapsed` `ensureBgChipDom` `bgcSetCollapsed` `updateBgChipFade` `captureBgFocus` `bgcFocusRow` `restoreBgFocus` `bgcFocusAfterCancel` `flashRelCard` `bgcOpenJob` `bgcCancelJob` `onBgChipClick` `renderBgChipPanel` `renderBgChip` `pollBgJobs` `refreshJobsNow` `syncJobs` `patchJobBadges` `jobFor` |
| 布局联动 (T-20261228-06 / 07 / 08) | 1 | `layoutBgChipStack` |
| 底部常驻完成通知栏 (T-20261228-06, 与 07/08 联动) | 13 | `doneTaskKey` `doneAckedTrim` `ackPlayDone` `doneLabel` `ensureDoneDock` `doneHtml` `captureDoneFocus` `restoreDoneFocus` `renderDoneDock` `ackDoneEvent` `afterDockAction` `onDoneDockClick` `checkPlayDone` |
| "进入电影"的选择框 | 11 | `showChooseDialog` `hideChooseDialog` `showViewerCard` `showViewerCancelled` `hideViewerCancelled` `showViewerRefused` `measureViewerTexts` `showViewerHint` `hideViewerHint` `showViewerPctParts` `hideViewerPct` |
| 浮层里的 .ts MSE 播放器(同一时刻最多一个) | 28 | `stopTsPlayer` `tsSleep` `tsAheadSec` `startTsPlayer` `tsProbe` `tsAnchor` `tsFetchLoop` `tsAppendLoop` `tsTrim` `tsSeekGuard` `tsPlayerFail` `remuxReason` `openLinkUrl` `openGoHref` `loadOpenInfo` `loadOpenInfoFailed` `applyOpenInfo` `revealOpenBtn` `jumpOpen` `hideOpenLink` `shortName` `fillOpenLink` `showOpenLink` `copyPlainText` `linkPanelShouldExit` `vOpenToast` `openViewer` `showCurrent` |
| 字幕(3.3) | 1 | `subCacheSet` |
| 标题读数 | 6 | `subNudgeText` `subFontText` `subFontChanged` `subPosChanged` `normalizeSubPos` `normalizeSubFont` |
| 按片记忆(2026-12-27 重设计): 键 fb-vsub:<rel>, 值 { t, o, p } | 28 | `vSubKey` `loadVideoSubPrefs` `saveVideoSubPrefs` `beginVideoSubPrefs` `tryRestoreSubTrack` `snapshotCueBaseline` `applySubOffset` `refreshSubtitleLayer` `applySubFont` `setSubOffset` `nudgeSubLine` `resetSubLine` `saveSubFontSize` `stepSubFont` `setSubFont` `resetSubFont` `syncSubMenu` `subHint` `hideSubHint` `subOpen` `closeSubMenu` `syncSubScroll` `clearSubTrack` `applySubsInfo` `subNameSpans` `renderSubMenu` `attachSubTrack` `loadSubtitle` |
| 外挂字幕(.srt / .vtt) | 8 | `langTag` `guessLangFromName` `loadExtSubtitle` `switchAudio` `step` `closeViewer` `focusablesIn` `trapTab` |
| 手机:手指左右滑 = 上一张 / 下一张 | 4 | `vSeekProbe` `vSeekMoved` `vSwipeDecide` `vSeekAbort` |
| 多选态的返回键 | 1 | `onCrumbClick` |
| 主题 | 5 | `themeSysText` `themeNow` `applyTheme` `syncThemeColor` `applyThumbLetterbox` |
| 主页卡片显示偏好 (T-20261224-02) | 28 | `homeGridCardDefaults` `normalizeHomeGridCardPrefs` `loadHomeGridCardPrefs` `saveHomeGridCardPrefs` `homeGridCardPref` `homeGridCardOffCount` `homeGridCardTotalOff` `homeGridCardAllDefault` `applyHomeGridCardPrefs` `homeGridCardInitPreview` `homeGridCardItemState` `homeGridCardHintHtml` `homeGridCardControlsHtml` `homeGridCardSubHtml` `homeGridCardTagHtml` `homeGridCardThumbInner` `homeGridCardPreviewCardHtml` `homeGridCardPreviewHtml` `syncHomeGridCardControls` `renderHomeGridCardSection` `setHomeGridCardPreviewSize` `setHomeGridCardPref` `resetHomeGridCardPrefs` `spHomeGridAskReset` `saveThemePref` `writeThemeCookie` `warnThemeStore` `syncThemeBtn` |
| ☰ 更多菜单(**手机专用**):视图 / 排序 / 主题 三节全在这一个里 | 4 | `syncMoreBtn` `syncMoreScroll` `openMoreMenu` `closeMoreMenu` |
| 主题的三段式(电脑端;手机段整组藏起来,同一份选项在 ☰ 的"主题"那一节里) | 1 | `syncThemeMenu` |
| 设置:灯箱两侧那两条翻页条 | 8 | `applyLbSettings` `syncSetMenu` `openSetMenu` `closeSetMenu` `setLbSetting` `toggleLbRev` `spGoSettings` `setThemeMode` |
| 双击返回守卫 | 2 | `spGuardPush` `spGuardClear` |
| 多选返回键的 intercept 吞并 | 1 | `spGuardHit` |
| 前进/刷新恢复的"激活闭环" | 30 | `spCurIdx` `spSyncIdx` `spCurrentTop` `spResumeIsCompact` `spResumeSetCompact` `spResumeDismiss` `spResumeOverlayShow` `spResumeMaybeShow` `spResumeBoot` `spGuardHeal` `spGuardRecheck` `spMarkChainBroken` `spFrameUrl` `spFrame` `spFrameReplace` `spGoSync` `spPushTrail` `spJumpUp` `spCloseTo` `spIsFloor` `spAtFloor` `spFloorGoto` `spGoto` `spExitTop` `spFloorPress` `normalizeCueColor` `cueRecentColor` `loadCueRecent` `applyCueStyle` `saveCueStyle` |
| 颜色空间辅助: 浮层用 HSL 定位, 存储与显示统一为 #rrggbb ---- */ | 11 | `cueHexToHsl` `cueHslToHex` `cueParseHexInput` `cueHslUI` `cueHslFromColor` `renderCueRecent` `rememberCueRecent` `clearCueRecent` `renderCueRow` `renderCuePopover` `syncCueUI` |
| 预览窗: 三段场景在同一个文件里, 靠 seek 切 | 4 | `spSeekScene` `startSpPreview` `stopSpPreview` `spShowMissing` |
| 自绘调色浮层: 打开/关闭, 当前色 + 十六进制, 2D 色域板, 色相滑杆, 最近使用 ---- */ | 5 | `cuePopOpen` `openCuePop` `closeCuePop` `cueFieldPointer` `commitCueHexInput` |
| 设置页: 管理分区 | 1 | `spFetch` |
| 统一数据-画面同步总线 SyncBus | 31 | `spSyncMerge` `spSyncStable` `spSyncStableKey` `spBrowseVisibleAncestor` `spFoldersSyncRefresh` `spFoldersPendingConsume` `spSyncRenderQueue` `spSyncRenderHeld` `spSyncRenderFlush` `spSyncRenderRelease` `spSyncRenderFocusTimeout` `spSyncMarkDirty` `spSyncClearDirty` `spSyncClearAllDirty` `spSyncClearDirtyDomain` `spSyncClearDirtyFields` `spSyncHoldOnLoad` `spSecRender` `spSyncWatchDirty` `spSyncDedupFetch` `spSyncFrozen` `spSyncTick` `spSyncStart` `spSyncBackoff` `spSyncRun` `spSyncKick` `spSyncRestart` `spSyncPause` `spSyncLeave` `spSyncStop` `spSyncCatchUp` |
| 失效信号长连接 | 5 | `spSyncDisconnect` `spSyncScheduleRetry` `spSyncAuthLeave` `spSyncConnect` `spSyncInvalidate` |
| 数据域 spec 注册表 | 1 | `spSyncReg` |
| 局部渲染壳 | 9 | `spSearchSlot` `spIdxHtml` `spBgChipApply` `spBgChipRender` `spEverythingDone` `spJobsPick` `spConvPick` `spSessPick` `spSyncRegisterSpecs` |
| 管理员登录 | 12 | `spAuthLoad` `spAuthSave` `spAuthClear` `spRandB64` `spLogin` `spAuthRender` `spAuthPopClose` `spAuthPopOpen` `spOnLogin` `spLogout` `spAct` `spIsRemotePage` |
| 配置损坏告警条 (T-20261231-02) | 10 | `spWarnStore` `spWarnState` `spWarnBar` `spWarnSync` `spWarnReconcile` `spWarnDismiss` `spWarnEnter` `spRefreshHomeConfig` `spReadonlyNote` `spCopy` |
| 浮层的键盘焦点 | 19 | `spFocusLayerRoot` `spRestoreFocus` `spDialog` `spDialogClose` `spAsk` `spDefaultLock` `spPermLock` `spNumLock` `spSecDenied` `spSecLockNote` `spSecLockWhy` `spNeed` `spNeedInput` `spNeedNumDisabled` `spLockHost` `spSrResetLock` `spSeg` `spSegLockAttrs` `spPickUsers` |
| 目录选择浮层 | 20 | `spNormDir` `spInDir` `spPickGo` `spPickJump` `spPickInput` `dirBoxes` `spCrumbList` `spPickDir` `spBrowseOpen` `spBrowseExit` `spBrowseRemember` `spBrowseRestore` `spBrowseUp` `spBrowseGo` `spBrowseJump` `spBrowseLeave` `spBrowseAnno` `spBrowseLoad` `spBrowseMore` `spBrowseCrumbSegs` |
| 覆盖表的 key(给分区浏览用, 与 server.js 同口径) */ | 6 | `spRelIn` `spOvKeyFor` `spDirClose` `spDirLoad` `spDirRepaint` `spDirPaint` |
| 分区: 共享文件夹 */ | 11 | `spEffUsers` `spOvShort` `spOvDisplay` `spFolderView` `spFolderViewSet` `spFolderSize` `spFolderSizeSet` `spShowHidden` `spShowHiddenSet` `spViewLabel` `spViewBtnHtml` |
| [查看] 菜单 | 11 | `spViewHost` `spViewMenuBuild` `spViewMenuSync` `spShadowPush` `spShadowDrop` `spShadowSelfBack` `spViewMenuOpen` `spFocusBackTry` `spViewMenuRestoreFocus` `spViewMenuClose` `spViewApply` |
| 列表隐藏 | 12 | `spHiddenOfRoot` `spHideSystem` `spLoadBrowseOpts` `spSetHideSystem` `spHidePath` `spHiddenSet` `spFolderData` `spIsDrivePath` `spOvBadgeText` `spOvBadgeHtml` `spFolderCards` `spFolderRows` |
| 分区内的目录浏览(第 2 / 3 层) | 7 | `spRootAt` `spEntryRole` `spCellSpec` `spBrowseEntry` `spOvScope` `spBrowseCards` `spBrowseRows` |
| 标题行视图控件 | 7 | `spCanHideSys` `spFoldersToolsHtml` `spFoldersToolsRender` `spRenderBrowse` `spRenderFolders` `spFolderMenuClose` `spFolderMenu` |
| 角标弹窗 | 6 | `spOvMenuClose` `spWhoTag` `spExcShort` `spMobExc` `spOvMenu` `spBrowseAct` |
| 输入模式 | 32 | `spInputMode` `spInputTouch` `spApplyGestures` `spSelPathOf` `spSelCtx` `spSelPaint` `spSelCommit` `spSelSelectable` `spSelReset` `spSelClear` `spSelToggle` `spSelOnly` `spOpenCell` `spInDragZone` `spSelRangeTo` `spSelMove` `spKillSelection` `spBindRubber` `spRbSwallow` `spSelTotal` `spSelAll` `spSelCountPaint` `spSelBatchSync` `spSelClearableCount` `spSelHideableCount` `spRootOvKeys` `spRootDirty` `spRootResetParts` `spSelRootResetCount` `spSelBatchDefs` `spSelMenuBatchHtml` `spSelBarSync` |
| 单击二分分发 | 2 | `spCellTap` `spCellTapPointer` |
| 手机端触摸手势(方案 C, 2026-10-31) | 23 | `spLpAttach` `spLpDetach` `spLpScroller` `spLpVibrate` `spLpCancel` `spLpOnStart` `spLpOnMove` `spLpOnEnd` `spLpClose` `spLpFire` `spLpApply` `spLpNearest` `spLpPaintTo` `spLpFlush` `spLpAuto` `spLpStopAuto` `spLpEnter` `spLpExit` `spSelPerm` `spSelResetRoots` `spSelRemove` `spSelClearRules` `spSelHide` |
| [添加文件夹...] 浮层 | 2 | `spAddCountPaint` `spAddHintText` |
| 引导提示条(#spAddCoach, 2026-11-03): 教"点按进入 / 长按选中" | 23 | `spCoachState` `spCoachSave` `spAddCoachSync` `spCoachUse` `spCoachOff` `spAddPref` `spAddGo` `spAddJump` `spAddOpen` `spAddFocusFirst` `spAddClose` `spAddLoad` `spAddUp` `spAddRestore` `spPickRestore` `spAddCardBits` `spAddGridHtml` `spAddListHtml` `spAddRender` `spAddPaintHint` `spAddPick` `spAddMenuClose` `spAddMenu` |
| 方案 C 硬规矩 #3(2026-11-03 真机钓出): 长按/连选抬手后浏览器补发的合成 | 4 | `spAddSubmit` `spCopyPath` `spSaveFolders` `spSaveOverrides` |
| 分区: 用户与账号 */ | 7 | `spFlipCard` `spRenderUsers` `spSaveUser` `spUserFormCheck` `spUserFields` `spUserWire` `spAddUser` |
| 分区: 封面图 / 缓存 | 17 | `spLoadThumb` `spAutoFlush` `spSegPress` `spCapFlush` `spAcc` `spCovNameBad` `spCovStartRename` `spCovOrderTo` `spCovDragDown` `spCovRowKey` `spRenderThumb` `spCacheAutoOutHtml` `spRenderCacheAutoOut` `spCapPanel` `spCapLimitFormula` `spRenderCache` `spSharpSource` |
| 分区: 视频播放 | 3 | `spRenderPlay` `spJobPanelBody` `spLoadJobs` |
| 分区: 搜索与索引 */ | 1 | `spLoadSearch` |
| 分区: 运行状态 */ | 10 | `spLoadStatus` `spStatusBytes` `spStatusUptime` `spStatusHtml` `spStatusTime` `spRenderStatus` `spStatusRefresh` `spOnStatus` `spEvState` `spEvPanelBody` |
| 搜索数值框: 失焦即存 (2026-11-13) */ | 7 | `srLimIsDefault` `spSrCfgFromDom` `spSrCfgToUi` `spSrUiToCfg` `spSrLimFlush` `spSrRefreshDefaultLock` `spRenderSearch` |
| 分区: 运行日志 */ | 3 | `spFollowSet` `spMoreMenuToggle` `spBindMenuKey` |
| 自绘滚动条 | 4 | `spBarAttach` `spBarSync` `spPreWrap` `spRenderLog` |
| T-20261221-01 (方案 B): 流式文本区增量追加与选区保护 | 19 | `spStreamPrepareRender` `spStreamBind` `spStreamFullRender` `spStreamAppend` `spStreamSetNotice` `spStreamDomOk` `spStreamRangeHits` `spStreamSelectionIn` `spStreamHasInteraction` `spStreamPointOffset` `spStreamTrimConflict` `spStreamTrim` `spStreamSelSync` `spStreamDragEnd` `spStreamWake` `spStreamPull` `spLogPull` `spLogStart` `spLogStop` |
| 管理审计 | 5 | `spAuditSnap` `spRenderAudit` `spAuditPull` `spAuditStart` `spAuditStop` |
| 窄档分区折叠 | 10 | `spNavSet` `spSyncSecTitles` `spNavLabel` `spSecReadonly` `spNavRoTag` `spApplySec` `spShowSec` `spLoadSec` `spLoadConfig` `spEnter` |
| 全部权限项数据(照样板 GROUPS/PRIV 逐字搬) | 35 | `spPerm` `spOwnPerms` `spAdmTargetName` `spCurPerms` `spAdmInherited` `spAdminAccounts` `spPermTally` `spPermTier` `spPermFoldAuto` `spPermFoldOpen` `spPermFoldSet` `spPermRosterHtml` `spPermRowsHtml` `spPermAsk` `spLoadAdmin` `spHm` `spAdminSessRows` `spAdmSeg` `spPermRow` `spPresetOf` `spPrivOnText` `spClosingNames` `spClosingSentence` `spTierPt` `spLastEdit` `panelPerms` `panelChan` `panelSess` `spAdminPanelBd` `spAdminShellOk` `spAdminSetPanelHtml` `spRenderAdmin` `spSaveAdmin` `spAuditFullscreen` `spOnAdmin` |
| 事件绑定(一次性) */ | 2 | `spSegOf` `spCloseTopLayer` |
| 各分区的动作 */ | 1 | `spOnFolders` |
| 手机多选态的三条纯界面动作(方案 C) | 1 | `spOnUsers` |
| 设置页折叠状态的驻留与批量开合 | 9 | `spAccLoad` `spAccDomState` `spAccSave` `spAccSyncReset` `spAccToggleAll` `spToggleAcc` `spSharpReset` `spOnCover` `spOnCache` |
| 缓存目录 | 6 | `spFfSave` `spFfAuto` `spOnPlay` `spOnSearch` `spLogFullscreen` `spOnLog` |
| 打开 / 关闭 ---- */ | 4 | `spHoldUnderMedia` `spUnholdUnderMedia` `openSetPage` `closeSetPage` |
| 视图:形式 + 档位 | 3 | `applyViewMode` `syncViewBtn` `announce` |
| 卡片 / 列表每行的操作菜单(下载 / 复制直链 / 查看详情) | 5 | `buildEntryMenu` `openEntryMenu` `closeEntryMenu` `copyEntryLink` `wireCardMenu` |
| 详情面板 | 5 | `openDetailPanel` `closeDetailPanel` `setDpText` `renderDetailPanel` `loadDetailAsync` |
| 下拉菜单的通用部分:定位 + 键盘.四份菜单(☰ 和电脑端那三份)共用这一份 | 7 | `placeMenu` `menuItems` `focusChecked` `menuKeyNav` `syncMenuChecks` `openViewMenu` `closeViewMenu` |
| 排序 | 4 | `syncSortMenu` `openSortMenu` `closeSortMenu` `setViewMode` |
| 六份菜单的开关:选完 / 外点 / 滚动 / 视口变化都从 closeAllMenus 走 | 1 | `closeAllMenus` |
| 视口变了就得重新量卡片/行高 | 10 | `handleViewportChange` `searchOpen` `searchActive` `syncSearchBtn` `openSearch` `closeSearch` `updateFindBtns` `leaveServerSearch` `runSearch` `dirFromHash` |
| #set | 1 | `isSetHash` |
| boot */ | 1 | `adoptThemePref` |
| T-20261227-01: custom subtitle overlay ---------------- */ | 34 | `subModeOn` `ensureSubLayer` `hideSubOverlay` `subOverlayAllowed` `playerGlueBlocked` `appendCueRich` `renderSubContent` `layoutSubOverlay` `refreshSubOverlay` `onSubTrackCueChange` `onSubVideoTime` `onSubVideoSeek` `onSubVideoMeta` `onSubVideoEmptied` `onSubVideoError` `bindSubEventsOnce` `bindSubVideo` `rebindSubTrack` `ensureSubLayerReady` `modeOf` `videoQueue` `resetBag` `onModeChange` `onManualNav` `onViewerCloseGlue` `dismissTransientForMode` `replayCurrent` `currentVideoEntry` `willAutoContinue` `onNaturalEnded` `init` `bootShared` `bootSettings` `bootHome` |

## 路由表 (server.js 的 /api 与静态入口)

从 handle() 里的 p 相等判断分支提取.

共 5 条:

`/` `/settings` `/file` `/api/play/start`
`/api/thumbcache`
