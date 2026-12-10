import { useState, type ChangeEvent } from 'react';
import { Check, Copy, Download, FileSpreadsheet, Laptop, Upload } from 'lucide-react';
import type {
  BridgeConfig,
  GradeRecord,
  HomeroomRecord,
  School,
  Student,
  StudentGender,
  SubjectAssignment,
} from '../types/erapor';
import {
  ERAPOR_PORT_PRESETS,
  buildTunnelCommand,
  parseImportedStudentRows,
  validateBridgeUrl,
} from '../utils/eraporLogic';
import {
  downloadStudentTemplateWorkbook,
  exportAssignmentWorkbook,
  exportFullSchoolWorkbook,
  parseSpreadsheetFile,
} from '../utils/excelService';

interface SyncBridgeViewProps {
  school: School;
  students: Student[];
  assignments: SubjectAssignment[];
  grades: GradeRecord[];
  homeroomRecords: HomeroomRecord[];
  bridgeConfig: BridgeConfig;
  isOperator: boolean;
  onImportStudents: (
    rows: Array<{ nis: string; nisn: string; name: string; className: string; gender: StudentGender }>,
  ) => Promise<number>;
  onSaveBridge: (config: Omit<BridgeConfig, 'updatedByUid' | 'updatedAt'>) => Promise<void>;
  onOpenTunnel?: () => void;
}

export function SyncBridgeView({
  school,
  students,
  assignments,
  grades,
  homeroomRecords,
  bridgeConfig,
  isOperator,
  onImportStudents,
  onSaveBridge,
  onOpenTunnel,
}: SyncBridgeViewProps) {
  const [subTab, setSubTab] = useState<'export' | 'import' | 'bridge'>('export');
  const [selectedExportAssignmentId, setSelectedExportAssignmentId] = useState<string>(
    assignments[0]?.id ?? '',
  );

  // Import state
  const [previewRows, setPreviewRows] = useState<
    Array<{ nis: string; nisn: string; name: string; className: string; gender: StudentGender }>
  >([]);
  const [defaultImportClass, setDefaultImportClass] = useState('5A');
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  // Bridge state
  const [appVariant, setAppVariant] = useState(bridgeConfig.appVariant);
  const [localPort, setLocalPort] = useState<number>(bridgeConfig.localPort);
  const [tunnelProvider, setTunnelProvider] = useState<'cloudflared' | 'ngrok'>('cloudflared');
  const [publicUrl, setPublicUrl] = useState(bridgeConfig.publicUrl);
  const [isActive, setIsActive] = useState(bridgeConfig.isActive);
  const [notes, setNotes] = useState(bridgeConfig.notes);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [bridgeMsg, setBridgeMsg] = useState<string | null>(null);
  const [savingBridge, setSavingBridge] = useState(false);

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportStatus(null);
    try {
      const rawRows = await parseSpreadsheetFile(file);
      const parsed = parseImportedStudentRows(rawRows, defaultImportClass);
      setPreviewRows(parsed);
      if (parsed.length === 0) {
        setImportStatus(
          'Tidak ditemukan baris siswa yang valid. Pastikan file memiliki kolom "Nama" / "Nama Peserta Didik".',
        );
      } else {
        setImportStatus(`Berhasil membaca ${parsed.length} data siswa dari file ${file.name}.`);
      }
    } catch {
      setImportStatus('Gagal membaca file Excel/CSV. Pastikan format file valid (.xlsx, .xls, atau .csv).');
    }
  }

  async function handleConfirmImport() {
    if (previewRows.length === 0) return;
    setImporting(true);
    try {
      const added = await onImportStudents(previewRows);
      setImportStatus(`${added} data siswa berhasil disimpan ke ruang sekolah online.`);
      setPreviewRows([]);
    } catch (err) {
      setImportStatus(err instanceof Error ? err.message : 'Gagal mengimpor siswa.');
    } finally {
      setImporting(false);
    }
  }

  async function handleCopyCommand() {
    const cmd = buildTunnelCommand(localPort, tunnelProvider);
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2000);
    } catch {
      setBridgeMsg('Salin perintah secara manual dari kotak di atas.');
    }
  }

  async function handleSaveBridgeClick() {
    const err = validateBridgeUrl(publicUrl);
    if (err) {
      setBridgeMsg(err);
      return;
    }
    setSavingBridge(true);
    setBridgeMsg(null);
    try {
      await onSaveBridge({
        localPort,
        appVariant,
        publicUrl: publicUrl.trim(),
        isActive,
        notes: notes.trim(),
      });
      setBridgeMsg('Pengaturan koneksi laptop e-Rapor berhasil disimpan.');
    } catch (e) {
      setBridgeMsg(e instanceof Error ? e.message : 'Gagal menyimpan pengaturan bridge.');
    } finally {
      setSavingBridge(false);
    }
  }

  const selectedAssignment = assignments.find((a) => a.id === selectedExportAssignmentId) ?? assignments[0];

  return (
    <div className="space-y-6">
      {/* Sub-navigation Segmented Control */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Sinkronisasi dengan e-Rapor Laptop</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Tarik hasil kerja guru ke format Excel e-Rapor, impor daftar siswa, atau hubungkan tautan langsung laptop Operator.
          </p>
        </div>

        <div className="inline-flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start max-w-full" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'export'}
            onClick={() => setSubTab('export')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'export' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Ekspor Nilai (.xlsx)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'import'}
            onClick={() => setSubTab('import')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'import' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Impor Data Siswa
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'bridge'}
            onClick={() => setSubTab('bridge')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'bridge' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Bridge Laptop Lokal
          </button>
        </div>
      </div>

      {/* Tab 1: Export to e-Rapor */}
      {subTab === 'export' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
            <div>
              <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <FileSpreadsheet className="w-5 h-5 text-teal-700" aria-hidden="true" />
                <h2>Ekspor Per Mata Pelajaran &amp; Kelas</h2>
              </div>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Unduh lembar Excel berisi NISN, Nama Siswa, Nilai TP, Nilai Akhir, serta Deskripsi Capaian Tertinggi &amp; Perlu Bimbingan untuk langsung diimpor ke aplikasi e-Rapor di laptop Operator.
              </p>

              <div className="mt-5">
                <label htmlFor="export-assignment-select" className="block text-xs font-medium text-slate-700 mb-1">
                  Pilih Kelas &amp; Mata Pelajaran
                </label>
                <select
                  id="export-assignment-select"
                  value={selectedAssignment?.id ?? ''}
                  onChange={(e) => setSelectedExportAssignmentId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  {assignments.length === 0 ? (
                    <option value="">Belum ada mata pelajaran</option>
                  ) : (
                    assignments.map((a) => (
                      <option key={a.id} value={a.id}>
                        Kelas {a.className} — {a.subjectName} ({a.filledCount}/{a.totalStudents} terisi)
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <button
              type="button"
              disabled={!selectedAssignment}
              onClick={() => {
                if (selectedAssignment) {
                  exportAssignmentWorkbook(school, selectedAssignment, students, grades);
                }
              }}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Unduh Excel Mata Pelajaran (.xlsx)</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
            <div>
              <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Download className="w-5 h-5 text-teal-700" aria-hidden="true" />
                <h2>Ekspor Rekap Lengkap Satu Sekolah</h2>
              </div>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Gabungkan progres seluruh guru, semua nilai mata pelajaran, dan absensi serta catatan wali kelas ke dalam satu workbook Excel multi-sheet.
              </p>

              <div className="mt-5 p-4 rounded-lg bg-slate-50 space-y-2 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Sheet 1: Rekap Progres Guru</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">{assignments.length} mapel</span>
                </div>
                <div className="flex justify-between">
                  <span>Sheet 2: Semua Nilai &amp; Deskripsi</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">{grades.length} rekaman</span>
                </div>
                <div className="flex justify-between">
                  <span>Sheet 3: Absensi &amp; Catatan Wali</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">{students.length} siswa</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => exportFullSchoolWorkbook(school, assignments, students, grades, homeroomRecords)}
              className="w-full py-2.5 px-4 text-sm font-semibold text-slate-900 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 transition-colors inline-flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Unduh Rekap Lengkap Sekolah (.xlsx)</span>
            </button>
          </div>
        </div>
      )}

      {/* Tab 2: Import Students */}
      {subTab === 'import' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Impor Daftar Siswa dari e-Rapor / Dapodik</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Unggah file .xlsx atau .csv hasil ekspor peserta didik agar guru tidak perlu mengetik ulang nama dan NISN siswa.
              </p>
            </div>
            <button
              type="button"
              onClick={() => downloadStudentTemplateWorkbook(school.name)}
              className="px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Unduh Contoh Template .xlsx</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label htmlFor="import-default-class" className="block text-xs font-medium text-slate-700 mb-1">
                Kelas Default (jika file tanpa kolom Rombel)
              </label>
              <input
                id="import-default-class"
                type="text"
                value={defaultImportClass}
                onChange={(e) => setDefaultImportClass(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="import-excel-file" className="block text-xs font-medium text-slate-700 mb-1">
                Pilih File Excel / CSV (.xlsx, .xls, .csv)
              </label>
              <input
                id="import-excel-file"
                type="file"
                accept=".xlsx,.xls,.csv"
                disabled={!isOperator}
                onChange={(e) => void handleFileSelect(e)}
                className="block w-full text-sm text-slate-700 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-slate-800 hover:file:bg-slate-200"
              />
            </div>
          </div>

          {!isOperator && (
            <p className="text-xs text-amber-700">
              Hanya akun Operator Sekolah yang dapat mengimpor atau mengubah daftar master siswa.
            </p>
          )}

          {importStatus && (
            <div role="status" className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800">
              {importStatus}
            </div>
          )}

          {previewRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Pratinjau Data Siswa ({previewRows.length} baris siap diimpor)
                </span>
                <button
                  type="button"
                  disabled={importing || !isOperator}
                  onClick={() => void handleConfirmImport()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{importing ? 'Mengimpor...' : 'Simpan Semua ke Ruang Sekolah'}</span>
                </button>
              </div>
              <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-3">NIS</th>
                      <th className="py-2 px-3">NISN</th>
                      <th className="py-2 px-3">Nama Siswa</th>
                      <th className="py-2 px-3">Kelas</th>
                      <th className="py-2 px-3">L/P</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewRows.slice(0, 30).map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-3 font-mono">{row.nis || '-'}</td>
                        <td className="py-2 px-3 font-mono">{row.nisn || '-'}</td>
                        <td className="py-2 px-3 font-medium text-slate-900">{row.name}</td>
                        <td className="py-2 px-3 font-mono">{row.className}</td>
                        <td className="py-2 px-3">{row.gender}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Optional Local e-Rapor Laptop Tunnel Bridge */}
      {subTab === 'bridge' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex items-start gap-3">
              <Laptop className="w-5 h-5 text-teal-700 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Koneksi Langsung Aplikasi e-Rapor di Laptop Operator (Opsional)
                </h2>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Gunakan Server Tunnel bawaan untuk menerjemahkan <code className="font-mono">http://localhost:8535</code> menjadi 1 URL online dan memantau guru yang login, atau tempel tautan eksternal di bawah.
                </p>
              </div>
            </div>
            {onOpenTunnel && (
              <button
                type="button"
                onClick={onOpenTunnel}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                Buka Server Tunnel Bawaan
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div>
                <label htmlFor="bridge-variant" className="block text-xs font-medium text-slate-700 mb-1">
                  Jenis Aplikasi e-Rapor di Laptop Anda
                </label>
                <select
                  id="bridge-variant"
                  value={appVariant}
                  disabled={!isOperator}
                  onChange={(e) => {
                    const selected = ERAPOR_PORT_PRESETS.find((p) => p.variant === e.target.value);
                    setAppVariant(e.target.value);
                    if (selected) setLocalPort(selected.defaultPort);
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  {ERAPOR_PORT_PRESETS.map((preset) => (
                    <option key={preset.variant} value={preset.variant}>
                      {preset.variant} (Port {preset.defaultPort})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="bridge-port" className="block text-xs font-medium text-slate-700 mb-1">
                    Port Lokal e-Rapor
                  </label>
                  <input
                    id="bridge-port"
                    type="number"
                    min={1}
                    max={65535}
                    disabled={!isOperator}
                    value={localPort}
                    onChange={(e) => setLocalPort(Number(e.target.value) || 5739)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label htmlFor="bridge-provider" className="block text-xs font-medium text-slate-700 mb-1">
                    Layanan Tunnel
                  </label>
                  <select
                    id="bridge-provider"
                    value={tunnelProvider}
                    onChange={(e) => setTunnelProvider(e.target.value as 'cloudflared' | 'ngrok')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    <option value="cloudflared">Cloudflare Quick Tunnel (Gratis)</option>
                    <option value="ngrok">Ngrok</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-medium text-slate-700">
                    Perintah Terminal / CMD di Laptop Operator
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyCommand()}
                    className="text-xs font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1"
                  >
                    {copiedCmd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCmd ? 'Tersalin' : 'Salin Perintah'}</span>
                  </button>
                </div>
                <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto">
                  {buildTunnelCommand(localPort, tunnelProvider)}
                </pre>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label htmlFor="bridge-public-url" className="block text-xs font-medium text-slate-700 mb-1">
                  Tautan Tunnel Aktif (untuk dibagikan ke guru)
                </label>
                <input
                  id="bridge-public-url"
                  type="url"
                  disabled={!isOperator}
                  placeholder="https://nama-acak.trycloudflare.com"
                  value={publicUrl}
                  onChange={(e) => setPublicUrl(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="flex items-center gap-2.5">
                <input
                  id="bridge-active-toggle"
                  type="checkbox"
                  disabled={!isOperator}
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <label htmlFor="bridge-active-toggle" className="text-xs font-medium text-slate-800">
                  Tampilkan tautan e-Rapor lokal aktif di halaman guru
                </label>
              </div>

              <div>
                <label htmlFor="bridge-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan Jadwal / Keterangan untuk Guru
                </label>
                <textarea
                  id="bridge-notes"
                  rows={2}
                  disabled={!isOperator}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              {bridgeMsg && (
                <div role="status" className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900">
                  {bridgeMsg}
                </div>
              )}

              {isOperator && (
                <button
                  type="button"
                  disabled={savingBridge}
                  onClick={() => void handleSaveBridgeClick()}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors"
                >
                  {savingBridge ? 'Menyimpan...' : 'Simpan Status Bridge Laptop'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
