!macro customInstall
  IfFileExists "$INSTDIR\resources\icon.ico" 0 done_taminnet_icon
    IfFileExists "$DESKTOP\${SHORTCUT_NAME}.lnk" 0 skip_taminnet_desktop
      CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\resources\icon.ico" 0
    skip_taminnet_desktop:
    IfFileExists "$SMPROGRAMS\${SHORTCUT_NAME}.lnk" 0 done_taminnet_icon
      CreateShortCut "$SMPROGRAMS\${SHORTCUT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\resources\icon.ico" 0
  done_taminnet_icon:
!macroend
