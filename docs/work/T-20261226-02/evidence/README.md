# T-20261226-02 证据目录

- `playdecode-direct.log`: `node test/playdecode.mjs` 最终直接运行 35 通过 / 0 失败 (含 B6 D1 跨键并发回归).
- `transcodecheck.log`: `node test/transcodecheck.mjs` 最终 133 通过 / 0 失败 (跨键普通只读查询仍看到强制任务).
- `iso-full.log`: 最终完整 `node test/runall.mjs --iso` 结果 90/90 通过 (23m07s, exit 0, 含 playdecode 35/0).
- `live-target-after-restart.json`: 最终代码重启 8787(PID 13976) 后, 默认 GPU headless Chrome 打开真实无间道 MKV: HEVC 直出 frames=40, 无 force 请求, 无异常, jobs 空. UTF-8 无 BOM.
- 首轮复核: `../verdict.md` ([RETURN] D1); 复审结论: `../verdict-r2.md`.
- 任务报告: `../report.md`.
