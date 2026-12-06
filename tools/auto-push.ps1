# ======================================================================
#  Begol — رفع تلقائي على GitHub
#  بيراقب الفولدر، وكل ما يحصل تعديل: يفحص المشروع، يعمل Commit، ويرفعه.
#  بيشتغل لوحده أول ما تفتح الفولدر في VS Code (Task: "Begol: رفع تلقائي").
#  للإيقاف: اقفل التيرمينال بتاعه أو اضغط Ctrl+C.
# ======================================================================
param([int]$Interval = 30)

$ErrorActionPreference = 'Continue'
Set-Location (Split-Path $PSScriptRoot -Parent)
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Write-Host ""
Write-Host "  Begol auto-push — بيراقب التعديلات كل $Interval ثانية" -ForegroundColor Cyan
# site link from the GitHub remote (works after renaming the repository)
$remote = (git remote get-url origin 2>$null)
if ($remote -match 'github\.com[:/]([^/]+)/([^/]+?)(\.git)?$') {
    Write-Host ("  الموقع: https://{0}.github.io/{1}/" -f $Matches[1].ToLower(), $Matches[2]) -ForegroundColor DarkGray
}
Write-Host ""

while ($true) {
    $changes = git status --porcelain
    git fetch -q origin main 2>$null
    $ahead = 0
    try { $ahead = [int](git rev-list --count origin/main..HEAD 2>$null) } catch { $ahead = 0 }

    if ($changes -or $ahead -gt 0) {
        node tools/check.mjs | Out-Host
        if ($LASTEXITCODE -ne 0) {
            Write-Host "  ✗ فيه مشكلة في الكود — مش هيترفع لحد ما تتصلح" -ForegroundColor Yellow
        } else {
            if ($changes) {
                git add -A
                git commit -q -m ("Auto update " + (Get-Date -Format "HH:mm:ss"))
            }
            git pull -q --rebase origin main
            git push -q -u origin main
            if ($LASTEXITCODE -eq 0) {
                Write-Host ("  ✓ اترفع على GitHub " + (Get-Date -Format "HH:mm:ss") + " — الموقع هيتحدث خلال دقيقة") -ForegroundColor Green
            } else {
                Write-Host "  ✗ الرفع فشل — اتأكد من الإنترنت أو تسجيل الدخول في GitHub" -ForegroundColor Red
            }
        }
    }
    Start-Sleep -Seconds $Interval
}
