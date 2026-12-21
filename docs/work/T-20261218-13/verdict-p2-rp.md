# P2 独立复验: SMB search async realpath 优化 (native realpath + 映射盘 UNC 回写)

- 复验者: p2-rp-verifier (独立子代理, 只读审查与只读实测, 未修改仓库文件)
- 复验日期: 2026-12-21 +08:00
- 范围: server.js 中 realRootNative/mapNativeRealToConfigured/resolvePathUnfilteredAsync 及 realRootNativeCache 清理; 移除 promisify/realpathAsync.

## 结论: [PASS] 无阻塞项

- [实测] 29 例 (映射根/子根, UNC, junction, SUBST, 根自身/尾斜杠/大小写/越界/缺失) 与同步一致; 根外 junction/share2 均 null.
- [读码] 仅在 `underRoot(real, realRootNative(root))` 后拼带分隔符 suffix, 无越界; catch 返 abs.
- [实测] getRoots 与 rootsUpdater.commit 清缓存; 无 TDZ; 无 promisify/realpathAsync 残留.
- 复验实测: q06routes 953/0, q02pathguard 29/0, searchidxasync 88/0.

## 附注 (非阻塞)

- docs/current 仍写旧 promisify 表述, 收尾已同步.
- 缺少映射盘/UNC 的新断言入库 (复验者独立探针已覆盖 29 例); 后续可补纯函数/集成回归.
- native realpath 不可用时 (旧 Node) realRootNative 回退 fs.realpathSync, 映射盘上可能保守返回 null; 当前支持 Node 版本均有 native.

## 边界

- SMB+netem 下 search 仍约 7.2s (1k p50), 属继续保留的残余; 高规格未覆盖不变.
