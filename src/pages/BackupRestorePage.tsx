import * as React from 'react';
import {
  Download,
  Upload,
  HardDriveUpload,
  DatabaseBackup,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  FileJson,
  RefreshCw,
  Info,
} from 'lucide-react';
import { format } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { useRecordsStore } from '@/store/useRecordsStore';
import type {
  BackupData,
  ConflictStrategy,
  ImportResult,
} from '@/store/useRecordsStore';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';

const BACKUP_FILE_VERSION = 1;

/**
 * 校验备份文件数据结构
 */
function validateBackupData(data: unknown): data is BackupData {
  if (typeof data !== 'object' || data === null) return false;
  const d = data as Record<string, unknown>;
  if (typeof d.version !== 'number') return false;
  if (typeof d.exportedAt !== 'string') return false;
  if (!Array.isArray(d.records)) return false;
  if (!Array.isArray(d.evidence)) return false;
  return true;
}

/**
 * 生成备份文件名
 */
function generateBackupFilename(): string {
  const timestamp = format(new Date(), 'yyyyMMdd-HHmmss');
  return `noise-journal-backup-${timestamp}.json`;
}

/**
 * 备份恢复页面
 * - 一键导出全部记录和证据元数据为 JSON 文件
 * - 从备份文件恢复数据，支持 ID 冲突时覆盖或跳过
 * - 展示导入结果统计
 */
const BackupRestorePage: React.FC = () => {
  const { records, evidence, exportBackup, importBackup } = useRecordsStore();

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const [showStrategyModal, setShowStrategyModal] = React.useState(false);
  const [showResultModal, setShowResultModal] = React.useState(false);
  const [showErrorModal, setShowErrorModal] = React.useState(false);
  const [pendingBackupData, setPendingBackupData] = React.useState<BackupData | null>(null);
  const [importResult, setImportResult] = React.useState<ImportResult | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string>('');
  const [isExporting, setIsExporting] = React.useState(false);
  const [isDragging, setIsDragging] = React.useState(false);

  const totalRecords = records.length;
  const totalEvidence = evidence.length;

  /**
   * 处理导出备份
   */
  const handleExport = React.useCallback(() => {
    setIsExporting(true);
    try {
      const backup = exportBackup();
      const jsonStr = JSON.stringify(backup, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = generateBackupFilename();
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('导出失败:', e);
      setErrorMessage(e instanceof Error ? e.message : '导出备份时发生未知错误');
      setShowErrorModal(true);
    } finally {
      setTimeout(() => setIsExporting(false), 400);
    }
  }, [exportBackup]);

  /**
   * 解析并校验上传的备份文件
   */
  const processFile = React.useCallback((file: File) => {
    if (!file.name.toLowerCase().endsWith('.json')) {
      setErrorMessage('请选择 .json 格式的备份文件');
      setShowErrorModal(true);
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const parsed = JSON.parse(text);

        if (!validateBackupData(parsed)) {
          setErrorMessage('备份文件格式不正确，无法识别');
          setShowErrorModal(true);
          return;
        }

        if (parsed.version > BACKUP_FILE_VERSION) {
          setErrorMessage(`备份文件版本过高（v${parsed.version}），请升级应用后再导入`);
          setShowErrorModal(true);
          return;
        }

        setPendingBackupData(parsed);
        setShowStrategyModal(true);
      } catch (err) {
        console.error('解析文件失败:', err);
        setErrorMessage('文件解析失败，请确认是有效的 JSON 备份文件');
        setShowErrorModal(true);
      }
    };
    reader.onerror = () => {
      setErrorMessage('文件读取失败，请重试');
      setShowErrorModal(true);
    };
    reader.readAsText(file);
  }, []);

  /**
   * 处理文件选择
   */
  const handleFileSelect = React.useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) processFile(file);
      e.target.value = '';
    },
    [processFile]
  );

  /**
   * 处理文件拖拽
   */
  const handleDragOver = React.useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = React.useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = React.useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file) processFile(file);
    },
    [processFile]
  );

  /**
   * 确认导入并执行
   */
  const handleConfirmImport = React.useCallback(
    (strategy: ConflictStrategy) => {
      if (!pendingBackupData) return;
      const result = importBackup(pendingBackupData, strategy);
      setImportResult(result);
      setShowStrategyModal(false);
      setPendingBackupData(null);
      setShowResultModal(true);
    },
    [pendingBackupData, importBackup]
  );

  const backupInfo = pendingBackupData
    ? {
        exportedAt: format(new Date(pendingBackupData.exportedAt), 'yyyy年MM月dd日 HH:mm', {
          locale: zhCN,
        }),
        recordCount: pendingBackupData.records.length,
        evidenceCount: pendingBackupData.evidence.length,
        version: pendingBackupData.version,
      }
    : null;

  return (
    <div className="animate-fade-in-up" style={{ opacity: 0, animationDelay: '50ms' }}>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <DatabaseBackup className="w-7 h-7 text-primary" />
          数据备份与恢复
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          一键导出全部记录和证据元数据，或从备份文件恢复，避免因更换设备或清缓存造成数据丢失
        </p>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        {/* ============== 导出备份卡片 ============== */}
        <Card>
          <CardContent className="p-6">
            <div className="flex items-start gap-4 mb-5">
              <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                <Download className="w-5 h-5 text-primary" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold text-slate-900 text-base">导出备份</h3>
                <p className="text-sm text-slate-500 mt-0.5 leading-relaxed">
                  将全部噪音记录和证据元数据打包为单个 JSON 文件，可保存至本地或云端
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-5">
              <div className="rounded-lg bg-slate-50 p-3 border border-slate-100">
                <div className="text-xs text-slate-500 mb-1">噪音记录</div>
                <div className="text-2xl font-bold text-primary">{totalRecords}</div>
                <div className="text-[11px] text-slate-400">条</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 border border-slate-100">
                <div className="text-xs text-slate-500 mb-1">证据材料</div>
                <div className="text-2xl font-bold text-accent">{totalEvidence}</div>
                <div className="text-[11px] text-slate-400">份</div>
              </div>
            </div>

            <Button
              variant="primary"
              size="md"
              fullWidth
              icon={isExporting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              onClick={handleExport}
              disabled={totalRecords === 0 && totalEvidence === 0}
            >
              {isExporting ? '正在导出...' : '一键导出 JSON 备份'}
            </Button>

            {(totalRecords === 0 && totalEvidence === 0) && (
              <p className="text-xs text-slate-400 text-center mt-2">
                当前没有可导出的数据
              </p>
            )}
          </CardContent>
        </Card>

        {/* ============== 恢复备份卡片 ============== */}
        <Card>
          <CardContent className="p-6">
            <div className="flex items-start gap-4 mb-5">
              <div className="w-11 h-11 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">
                <HardDriveUpload className="w-5 h-5 text-accent" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold text-slate-900 text-base">恢复备份</h3>
                <p className="text-sm text-slate-500 mt-0.5 leading-relaxed">
                  选择之前导出的 JSON 备份文件，将数据恢复到当前设备
                </p>
              </div>
            </div>

            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={cn(
                'border-2 border-dashed rounded-xl p-6 mb-4 text-center transition-all cursor-pointer',
                isDragging
                  ? 'border-primary bg-primary/5'
                  : 'border-slate-200 bg-slate-50/50 hover:border-primary/40 hover:bg-primary/5'
              )}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileSelect}
                className="hidden"
              />
              <FileJson
                className={cn(
                  'w-10 h-10 mx-auto mb-3 transition-colors',
                  isDragging ? 'text-primary' : 'text-slate-400'
                )}
              />
              <p className="text-sm font-medium text-slate-700 mb-1">
                点击选择文件，或拖拽 JSON 文件到此处
              </p>
              <p className="text-xs text-slate-400">仅支持本应用导出的 .json 备份文件</p>
            </div>

            <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 p-3">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-800 leading-relaxed">
                恢复数据时，若遇到 ID 相同的记录或证据，会询问您选择「覆盖」或「跳过」。
                建议先导出当前数据作为备份，再执行恢复操作。
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ============== 冲突策略选择弹窗 ============== */}
      <Modal
        open={showStrategyModal}
        onClose={() => {
          setShowStrategyModal(false);
          setPendingBackupData(null);
        }}
        title="恢复数据"
        subtitle={`检测到备份文件：${backupInfo?.recordCount} 条记录，${backupInfo?.evidenceCount} 份证据`}
        size="lg"
        footer={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setShowStrategyModal(false);
                setPendingBackupData(null);
              }}
            >
              取消
            </Button>
          </div>
        }
      >
        {backupInfo && (
          <div className="space-y-5">
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-4">
              <div className="grid grid-cols-3 gap-3 text-sm">
                <div>
                  <div className="text-slate-500 text-xs mb-1">备份时间</div>
                  <div className="font-medium text-slate-800">{backupInfo.exportedAt}</div>
                </div>
                <div>
                  <div className="text-slate-500 text-xs mb-1">记录数</div>
                  <div className="font-medium text-slate-800">{backupInfo.recordCount} 条</div>
                </div>
                <div>
                  <div className="text-slate-500 text-xs mb-1">证据数</div>
                  <div className="font-medium text-slate-800">{backupInfo.evidenceCount} 份</div>
                </div>
              </div>
            </div>

            <div>
              <div className="text-sm font-medium text-slate-800 mb-3 flex items-center gap-1.5">
                <Info className="w-4 h-4 text-primary" />
                选择 ID 冲突时的处理方式
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleConfirmImport('skip')}
                  className="text-left rounded-xl border-2 border-slate-200 p-4 hover:border-primary/50 hover:bg-primary/5 transition-all group"
                >
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 group-hover:bg-primary/10 flex items-center justify-center transition-colors">
                      <XCircle className="w-4 h-4 text-slate-500 group-hover:text-primary transition-colors" />
                    </div>
                    <span className="font-semibold text-slate-800 group-hover:text-primary transition-colors">
                      跳过重复
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    保留当前设备已有数据，跳过备份中 ID 相同的记录和证据
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleConfirmImport('overwrite')}
                  className="text-left rounded-xl border-2 border-slate-200 p-4 hover:border-accent/50 hover:bg-accent/5 transition-all group"
                >
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 group-hover:bg-accent/10 flex items-center justify-center transition-colors">
                      <RefreshCw className="w-4 h-4 text-slate-500 group-hover:text-accent transition-colors" />
                    </div>
                    <span className="font-semibold text-slate-800 group-hover:text-accent transition-colors">
                      覆盖已有
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    用备份中的数据覆盖当前设备中 ID 相同的记录和证据
                  </p>
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ============== 导入结果弹窗 ============== */}
      <Modal
        open={showResultModal}
        onClose={() => {
          setShowResultModal(false);
          setImportResult(null);
        }}
        title="导入完成"
        subtitle="数据已恢复到本地存储"
        size="md"
        footer={
          <Button
            variant="primary"
            onClick={() => {
              setShowResultModal(false);
              setImportResult(null);
            }}
          >
            完成
          </Button>
        }
      >
        {importResult && (
          <div className="space-y-4">
            <div className="flex items-center justify-center py-2">
              <div className="w-16 h-16 rounded-full bg-green-50 flex items-center justify-center">
                <CheckCircle2 className="w-10 h-10 text-green-600" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-green-50 border border-green-200 p-4 text-center">
                <div className="text-xs text-green-700 mb-1">成功导入记录</div>
                <div className="text-3xl font-bold text-green-700">
                  {importResult.recordsImported}
                </div>
                <div className="text-[11px] text-green-600">条</div>
              </div>
              <div className="rounded-lg bg-green-50 border border-green-200 p-4 text-center">
                <div className="text-xs text-green-700 mb-1">成功导入证据</div>
                <div className="text-3xl font-bold text-green-700">
                  {importResult.evidenceImported}
                </div>
                <div className="text-[11px] text-green-600">份</div>
              </div>
            </div>

            {(importResult.recordsSkipped > 0 || importResult.evidenceSkipped > 0) && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-4">
                <div className="text-sm font-medium text-amber-800 mb-2 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  以下数据因 ID 冲突被跳过
                </div>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div className="text-amber-700">
                    记录：<span className="font-semibold">{importResult.recordsSkipped}</span> 条
                  </div>
                  <div className="text-amber-700">
                    证据：<span className="font-semibold">{importResult.evidenceSkipped}</span> 份
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-center">
              <span className="text-xs text-slate-500">
                当前总计：
                <span className="font-semibold text-slate-700 mx-1">{records.length}</span>
                条记录，
                <span className="font-semibold text-slate-700 mx-1">{evidence.length}</span>
                份证据
              </span>
            </div>
          </div>
        )}
      </Modal>

      {/* ============== 错误提示弹窗 ============== */}
      <Modal
        open={showErrorModal}
        onClose={() => {
          setShowErrorModal(false);
          setErrorMessage('');
        }}
        title="操作失败"
        size="md"
        footer={
          <Button
            variant="primary"
            onClick={() => {
              setShowErrorModal(false);
              setErrorMessage('');
            }}
          >
            我知道了
          </Button>
        }
      >
        <div className="flex items-start gap-3 py-2">
          <div className="w-10 h-10 rounded-full bg-rose-50 flex items-center justify-center shrink-0">
            <XCircle className="w-6 h-6 text-rose-600" />
          </div>
          <div>
            <p className="font-medium text-slate-800 mb-1">无法完成操作</p>
            <p className="text-sm text-slate-600 leading-relaxed">{errorMessage}</p>
          </div>
        </div>
      </Modal>
    </div>
  );
};

BackupRestorePage.displayName = 'BackupRestorePage';

export default BackupRestorePage;
