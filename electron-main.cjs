const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    title: 'CultoGen',
    icon: path.join(__dirname, 'build/icon.ico'),
    backgroundColor: '#2b2b2b',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  // Oculta o menu padrão do sistema para visual limpo de aplicativo moderno
  Menu.setApplicationMenu(null);

  // Carrega os arquivos estáticos compilados do Vite
  mainWindow.loadFile(path.join(__dirname, 'dist/index.html'));
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
