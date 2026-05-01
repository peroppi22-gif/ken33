# Codex Mobile

スマホから GitHub Issue を作り、PC 側の `mobile_codex_agent.py` が許可済みプログラムだけを実行するためのスマホ向け画面です。

## スマホ側

1. この `mobile_codex_app` フォルダを GitHub Pages で公開します。
2. スマホでサイトを開きます。
3. 設定画面で `owner`、`repo`、fine-grained token、label を保存します。
4. 操作画面から実行したい項目を選びます。

fine-grained token は対象リポジトリだけに限定し、Issues の read/write 権限だけを付けてください。

## PC 側

PC 側はワークスペース直下の `mobile_codex_agent.py` を動かします。

```powershell
$env:GITHUB_REPOSITORY="owner/repo"
$env:GITHUB_TOKEN="github_pat_..."
.\run_mobile_codex_agent_loop.cmd
```

スマホから送った依頼は GitHub Issue として残り、PC 側で処理が終わると Issue に結果コメントが付きます。
