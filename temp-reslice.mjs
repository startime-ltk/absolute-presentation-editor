/**
 * 一次性脚本：从 temp/iconsheets/sheet1.png + sheet4.png 重新切片生图图标。
 * 相对上一版的改进：alpha 映射 (232-lum)/(232-70) → (246-lum)/(246-85)，
 * 让 16px 下的浅灰抗锯齿边缘更实；同时把输出统一到 64×64 透明底。
 */
import fs from 'node:fs';

// 在 PowerShell 里用 System.Drawing 做（本机无 python/PIL），这里只写配置供 pwsh 读取。
const config = {
  sheets: [
    {
      file: 'sheet1.png',
      rows: [178, 392, 606, 818],
      cols: [108, 270, 432, 592, 752, 912],
      names: [
        ['text', 'image', 'shapes', 'line', 'table', 'chart'],
        ['smartart', 'media', 'notes', 'undo', 'redo', 'format-painter'],
        ['grid', 'ruler', 'find', 'doc', 'export', 'present'],
        ['save', 'open', 'print', 'import', 'template', 'help'],
      ],
    },
    {
      file: 'sheet4.png',
      cells: [[0, 376], [376, 664], [664, 1024]],
      rowCells: [[0, 524], [524, 1024]],
      names: [['layout', 'json', 'pptx'], ['plus', 'menu', 'sliders']],
    },
  ],
  alpha: { hi: 246, lo: 85 },
  out: 'src/assets/icons',
};
fs.writeFileSync('F:/deepseekharne-workspace/temp/iconsheets/reslice-config.json', JSON.stringify(config, null, 2));
console.log('config written');
