# Removes the "start with Windows" login item that the agent registers for the current user.
!macro customUnInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Sugmya Metrics Agent"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "SugmyaMetricsAgent"
!macroend
