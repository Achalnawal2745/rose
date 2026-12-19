param([switch]$Speak)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
if ($Speak) {
    $speaker = [System.Speech.Synthesis.SpeechSynthesizer]::new()
    try { $speaker.Speak([Console]::ReadLine()) } finally { $speaker.Dispose() }
    exit
}
. (Join-Path $PSScriptRoot 'win-speech.ps1')
$info = Get-DesktopRecognizer
if ($null -eq $info) {
    Start-WinRtSpeech -Mode dictate
    exit 0
}
$engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($info)
try {
    $engine.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
    $engine.SetInputToDefaultAudioDevice()
    [Console]::WriteLine('READY')
    while ($true) {
        $r = $engine.Recognize([TimeSpan]::FromSeconds(4))
        if ($null -ne $r -and $r.Confidence -ge 0.50) {
            [Console]::WriteLine('TEXT ' + $r.Text)
        }
    }
} finally {
    $engine.Dispose()
}
