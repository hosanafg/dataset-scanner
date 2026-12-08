/**
 * Faz parsing de `classes.txt` (uma classe por linha, índice 0-based).
 */
export function parseClassesTxt(content: string): Record<number, string> {
  const result: Record<number, string> = {};
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  lines.forEach((name, idx) => {
    result[idx] = name;
  });
  return result;
}

/**
 * Faz parsing dos formatos padrão YOLO de `data.yaml`:
 * - Lista inline: `names: ['cat', 'dog']`
 * - Bloco de sequência:
 *     names:
 *       - cat
 *       - dog
 * - Mapeamento índice -> nome:
 *     names:
 *       0: cat
 *       1: dog
 */
export function parseDataYaml(content: string): Record<number, string> {
  const result: Record<number, string> = {};
  const lines = content.split(/\r?\n/);

  const stripQuotes = (s: string) => s.trim().replace(/^['"]|['"]$/g, '').trim();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    // Caso 1: names: [a, b, c]
    const inlineMatch = trimmed.match(/^names\s*:\s*\[(.*)\]\s*(?:#.*)?$/);
    if (inlineMatch) {
      const inner = inlineMatch[1].trim();
      if (!inner) return result;
      inner.split(',').forEach((token, idx) => {
        const cleaned = stripQuotes(token);
        if (cleaned) result[idx] = cleaned;
      });
      return result;
    }

    // Caso 2 e 3: names: seguido por bloco indentado
    if (/^names\s*:\s*(?:#.*)?$/.test(trimmed)) {
      const baseIndent = line.search(/\S/);
      let seqIdx = 0;

      for (let j = i + 1; j < lines.length; j++) {
        const nextLine = lines[j];
        const nextTrimmed = nextLine.trim();
        if (!nextTrimmed || nextTrimmed.startsWith('#')) continue;

        const nextIndent = nextLine.search(/\S/);
        if (nextIndent <= baseIndent) break;

        // Sequência YAML: - nome
        const seqMatch = nextTrimmed.match(/^-\s+(.+?)(?:\s+#.*)?$/);
        if (seqMatch) {
          result[seqIdx++] = stripQuotes(seqMatch[1]);
          continue;
        }

        // Mapa YAML: 0: nome
        const mapMatch = nextTrimmed.match(/^(\d+)\s*:\s*(.+?)(?:\s+#.*)?$/);
        if (mapMatch) {
          const id = Number.parseInt(mapMatch[1], 10);
          result[id] = stripQuotes(mapMatch[2]);
        }
      }
      return result;
    }
  }

  return result;
}

/**
 * Resolve o nome da classe pelo ID, aplicando o fallback `Class <id>` (CA-03).
 */
export function resolveClassName(classId: number, classNames: Record<number, string>): string {
  if (classId < 0) return 'Sem anotação';
  return classNames[classId] ?? `Class ${classId}`;
}

/**
 * Faz parsing de um arquivo `classes.txt` ou `data.yaml` selecionado manualmente pelo usuário.
 */
export async function parseUploadedClassMetadata(file: File): Promise<{
  filename: 'classes.txt' | 'data.yaml';
  rawContent: string;
  classNames: Record<number, string>;
}> {
  const rawContent = await file.text();
  const isYaml = file.name.toLowerCase().endsWith('.yaml') || file.name.toLowerCase().endsWith('.yml');
  const classNames = isYaml ? parseDataYaml(rawContent) : parseClassesTxt(rawContent);

  if (Object.keys(classNames).length === 0) {
    throw new Error(
      `Nenhuma classe válida encontrada em "${file.name}". Verifique se o arquivo contém uma classe por linha (classes.txt) ou a chave "names:" (data.yaml).`
    );
  }

  return {
    filename: isYaml ? 'data.yaml' : 'classes.txt',
    rawContent,
    classNames,
  };
}
