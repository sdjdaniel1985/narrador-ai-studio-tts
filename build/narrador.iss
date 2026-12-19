; Instalador do Narrador (Google AI Studio TTS) - Inno Setup 6
; Compilar: "C:\Users\w10\AppData\Local\Programs\Inno Setup 6\ISCC.exe" build\narrador.iss
; Gera dist\NarradorAIStudio-Setup-0.2.1.exe
; NAO inclui contas Google, perfil do Chrome nem audios gerados (esses ficam em %LOCALAPPDATA%\AIStudioTTS e saida\).

#define AppName "Narrador AI Studio TTS"
#define AppVersion "0.2.1"
#define AppExe "ABRIR.bat"

[Setup]
AppId={{6F1B2C3D-9A41-4E7B-B2C5-0D8E7F6A5B4C}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher=Narrador AI
DefaultDirName={localappdata}\Programs\NarradorAIStudio
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=NarradorAIStudio-Setup-{#AppVersion}
SetupIconFile=narrador.ico
UninstallDisplayName={#AppName}
UninstallDisplayIcon={app}\narrador.ico
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern light
DisableWelcomePage=no
WizardImageFile=wizard_logo.png
WizardSmallImageFile=wizard_small.png
MinVersion=10.0

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Tasks]
Name: "desktopicon"; Description: "Criar atalho na Área de Trabalho"; GroupDescription: "Atalhos:"

[Files]
Source: "..\navegador.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\motor.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\texto.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\wav.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\contas.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\servidor.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\painel.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\gerar.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\gerar_amostras.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\painel.html"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\package.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\ABRIR.bat"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\LEIA-ME.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\assets\icone.png"; DestDir: "{app}\assets"; Flags: ignoreversion
Source: "..\assets\logo.png"; DestDir: "{app}\assets"; Flags: ignoreversion
Source: "narrador.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\vozes\catalogo.json"; DestDir: "{app}\vozes"; Flags: ignoreversion
Source: "..\vozes\*.wav"; DestDir: "{app}\vozes"; Flags: ignoreversion
Source: "..\vozes\*.mp3"; DestDir: "{app}\vozes"; Flags: ignoreversion
Source: "..\node_modules\*"; DestDir: "{app}\node_modules"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "C:\Program Files\nodejs\node.exe"; DestDir: "{app}\runtime"; Flags: ignoreversion

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExe}"; WorkingDir: "{app}"; IconFilename: "{app}\narrador.ico"
Name: "{group}\Leia-me"; Filename: "{app}\LEIA-ME.txt"
Name: "{group}\Desinstalar {#AppName}"; Filename: "{uninstallexe}"
Name: "{userdesktop}\{#AppName}"; Filename: "{app}\{#AppExe}"; WorkingDir: "{app}"; IconFilename: "{app}\narrador.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\{#AppExe}"; Description: "Abrir o {#AppName} agora"; Flags: postinstall shellexec nowait skipifsilent

[UninstallDelete]
; so remove sobras do proprio programa; saida\ (audios do usuario) e %LOCALAPPDATA%\AIStudioTTS ficam
Type: filesandordirs; Name: "{app}\node_modules"
Type: filesandordirs; Name: "{app}\runtime"
