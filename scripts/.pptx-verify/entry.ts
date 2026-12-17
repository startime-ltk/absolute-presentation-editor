import * as exp from '../../src/export/pptx';
import * as imp from '../../src/import/pptx';
import * as zip from '../../src/export/zip';
import * as unzip from '../../src/utils/unzip';
(globalThis as unknown as Record<string, unknown>).APEExp = exp;
(globalThis as unknown as Record<string, unknown>).APIImp = imp;
(globalThis as unknown as Record<string, unknown>).APEZip = zip;
(globalThis as unknown as Record<string, unknown>).APEUnzip = unzip;
