export interface ExtractedUploadFile {
  file: File;
  relativePath?: string;
}

interface WebkitFileSystemEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
  file?: (success: (file: File) => void, error?: (err: unknown) => void) => void;
  createReader?: () => {
    readEntries: (
      success: (entries: WebkitFileSystemEntry[]) => void,
      error?: (err: unknown) => void
    ) => void;
  };
}

function readAllDirectoryEntries(
  reader: NonNullable<WebkitFileSystemEntry['createReader']> extends () => infer R
    ? R
    : never
): Promise<WebkitFileSystemEntry[]> {
  return new Promise((resolve, reject) => {
    const entries: WebkitFileSystemEntry[] = [];
    const readBatch = () => {
      reader.readEntries((batch) => {
        if (batch.length === 0) {
          resolve(entries);
        } else {
          entries.push(...batch);
          readBatch();
        }
      }, reject);
    };
    readBatch();
  });
}

async function traverseEntry(
  entry: WebkitFileSystemEntry,
  prefix = ''
): Promise<ExtractedUploadFile[]> {
  if (entry.isFile && entry.file) {
    return new Promise((resolve) => {
      entry.file!(
        (file) => {
          const rel = prefix ? `${prefix}/${file.name}` : undefined;
          resolve([{ file, relativePath: rel }]);
        },
        () => resolve([])
      );
    });
  }

  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const children = await readAllDirectoryEntries(reader);
    const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
    const nested: ExtractedUploadFile[] = [];
    for (const child of children) {
      const files = await traverseEntry(child, nextPrefix);
      nested.push(...files);
    }
    return nested;
  }

  return [];
}

export async function extractFilesFromDataTransfer(
  dataTransfer: DataTransfer
): Promise<ExtractedUploadFile[]> {
  const results: ExtractedUploadFile[] = [];

  if (dataTransfer.items && dataTransfer.items.length > 0) {
    const entries: WebkitFileSystemEntry[] = [];
    for (let i = 0; i < dataTransfer.items.length; i++) {
      const item = dataTransfer.items[i] as DataTransferItem & {
        webkitGetAsEntry?: () => WebkitFileSystemEntry | null;
      };
      if (item.kind === 'file' && typeof item.webkitGetAsEntry === 'function') {
        const entry = item.webkitGetAsEntry();
        if (entry) entries.push(entry);
      }
    }

    if (entries.length > 0) {
      for (const entry of entries) {
        const extracted = await traverseEntry(entry);
        results.push(...extracted);
      }
      return results;
    }
  }

  if (dataTransfer.files && dataTransfer.files.length > 0) {
    for (let i = 0; i < dataTransfer.files.length; i++) {
      results.push({ file: dataTransfer.files[i] });
    }
  }

  return results;
}
