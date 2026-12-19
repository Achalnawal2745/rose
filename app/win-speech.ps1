function Get-DesktopRecognizer {
  Add-Type -AssemblyName System.Speech
  $installed = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
  foreach ($tag in @('en-US', 'en-IN', 'en-GB')) {
    $hit = $installed | Where-Object { $_.Culture.Name -eq $tag } | Select-Object -First 1
    if ($hit) { return $hit }
  }
  $en = $installed | Where-Object { $_.Culture.Name -like 'en-*' } | Select-Object -First 1
  if ($en) { return $en }
  return ($installed | Select-Object -First 1)
}

function Start-WinRtSpeech {
  param(
    [ValidateSet('wake', 'dictate')]
    [string]$Mode
  )
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  [Windows.Media.SpeechRecognition.SpeechRecognizer, Windows.Media.SpeechRecognition, ContentType=WindowsRuntime] | Out-Null
  [Windows.Globalization.Language, Windows.Globalization, ContentType=WindowsRuntime] | Out-Null
  $supported = @([Windows.Media.SpeechRecognition.SpeechRecognizer]::SupportedTopicLanguages | Select-Object -ExpandProperty LanguageTag)
  $tag = @('en-US', 'en-IN', 'en-GB') | Where-Object { $supported -contains $_ } | Select-Object -First 1
  if (-not $tag) { $tag = $supported | Select-Object -First 1 }
  if (-not $tag) {
    [Console]::WriteLine('ERR NO_RECOGNIZER')
    exit 1
  }
  $rec = [Windows.Media.SpeechRecognition.SpeechRecognizer]::new([Windows.Globalization.Language]::new($tag))
  $asOp = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation*'
  })[0]
  try {
    $comp = $asOp.MakeGenericMethod([Windows.Media.SpeechRecognition.SpeechRecognitionCompilationResult]).Invoke($null, @($rec.CompileConstraintsAsync())).GetAwaiter().GetResult()
    if ($comp.Status.ToString() -ne 'Success') {
      [Console]::WriteLine('ERR COMPILE ' + $comp.Status)
      exit 1
    }
    $asAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and -not $_.IsGenericMethod -and $_.GetParameters().Count -eq 1
    })[0]
    $asAction.Invoke($null, @($rec.ContinuousRecognitionSession.StartAsync())).GetAwaiter().GetResult()
    $asAction.Invoke($null, @($rec.ContinuousRecognitionSession.StopAsync())).GetAwaiter().GetResult()
    $recOp = $asOp.MakeGenericMethod([Windows.Media.SpeechRecognition.SpeechRecognitionResult])
    [Console]::WriteLine('READY')
    while ($true) {
      $res = $recOp.Invoke($null, @($rec.RecognizeAsync())).GetAwaiter().GetResult()
      if ($null -eq $res) { continue }
      $status = $res.Status.ToString()
      if ($status -eq 'MicrophoneUnavailable') {
        [Console]::WriteLine('ERR MIC')
        exit 1
      }
      if ($status -eq 'TopicLanguageNotSupported') {
        [Console]::WriteLine('ERR NO_RECOGNIZER')
        exit 1
      }
      if ($status -ne 'Success' -or [string]::IsNullOrWhiteSpace($res.Text)) { continue }
      if ($Mode -eq 'dictate') {
        [Console]::WriteLine('TEXT ' + $res.Text)
        continue
      }
      $conf = $res.Confidence.ToString()
      if ($conf -eq 'High' -or $res.RawConfidence -ge 0.85) {
        [Console]::WriteLine('HEARD ' + $res.Text)
      } elseif ($conf -eq 'Medium' -or $res.RawConfidence -ge 0.76) {
        [Console]::WriteLine('UNSURE ' + $res.Text)
      }
    }
  } catch {
    $msg = $_.Exception.ToString()
    if ($msg -match 'privacy policy') { [Console]::WriteLine('ERR PRIVACY_POLICY') }
    elseif ($msg -match 'microphone|audio|capture|device') { [Console]::WriteLine('ERR MIC') }
    else {
      $detail = if ($_.Exception.InnerException) { $_.Exception.InnerException.Message } else { $_.Exception.Message }
      [Console]::WriteLine('ERR ' + ($detail -replace '[\r\n]+', ' '))
    }
    exit 1
  } finally {
    $rec.Dispose()
  }
}
