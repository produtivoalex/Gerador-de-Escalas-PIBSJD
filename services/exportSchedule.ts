import { toPng } from 'html-to-image';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export function downloadFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportSchedule(element: HTMLElement, month: string, format: 'png' | 'pdf') {
  await document.fonts.ready;
  const dataUrl = await toPng(element, {
    pixelRatio: 2.5,
    backgroundColor: '#FFFFFF',
    cacheBust: true,
    width: element.offsetWidth,
    height: element.offsetHeight,
    style: { transform: 'none', margin: '0' }
  });

  const fileName = `Escala-${month.replace(/\s+/g, '-')}.${format}`;

  // Se estiver rodando nativamente no celular (Android APK)
  if (Capacitor.isNativePlatform()) {
    try {
      const base64Data = dataUrl.split(',')[1];
      const savedFile = await Filesystem.writeFile({
        path: fileName,
        data: base64Data,
        directory: Directory.Cache
      });

      // Abre o diálogo nativo do Android permitindo Salvar Imagem, Enviar no WhatsApp, etc.
      await Share.share({
        title: `Escala de Culto - ${month}`,
        text: `Escala da Igreja Batista em São José do Divino - PI (${month})`,
        url: savedFile.uri,
        dialogTitle: 'Compartilhar ou Salvar Escala'
      });
      return;
    } catch (err) {
      console.error('Falha ao compartilhar via Capacitor nativo', err);
      // Fallback para download web caso falhe
    }
  }

  // Comportamento para Web / Desktop (.exe)
  if (format === 'png') {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = fileName;
    link.click();
  } else {
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
    pdf.addImage(dataUrl, 'PNG', 0, 0, 297, 210, undefined, 'FAST');
    pdf.save(`Escala-${month}.pdf`);
  }
}
