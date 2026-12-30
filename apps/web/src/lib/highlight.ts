export interface Token { text: string; color: string }

const hash = /#.*/;
const comments: Record<string, RegExp> = { css: /\/\*.*?(?:\*\/|$)/, html: /<!--.*?(?:-->|$)/, json: /(?!)/, md: /(?!)/, py: hash, sh: hash, yml: hash, yaml: hash, toml: hash };
const words = 'import|from|as|export|default|const|let|var|function|return|new|class|extends|implements|interface|type|enum|public|private|protected|static|readonly|async|await|if|else|for|while|do|of|in|switch|case|break|continue|try|catch|finally|throw|def|with|lambda|pass|raise|using|namespace|void|struct|func|package|fn|mut|use|select|where|insert|update|delete';
const keyword = new RegExp(`^(?:${words})$`);

export const extensionOf = (path: string) => (/\.([^./]+)$/.exec(path)?.[1] ?? '').toLowerCase();

/** Colours one line at a time, so a comment or text over several lines stays plain. It gives text, never HTML. */
export function highlighter(path: string): (line: string) => Token[] {
  const extension = extensionOf(path);
  if (['md', 'txt', ''].includes(extension)) return (line) => [{ text: line, color: '' }];
  const comment = comments[{ vue: 'html', svg: 'html', xml: 'html', htm: 'html', scss: 'css' }[extension] ?? extension] ?? /\/\/.*|\/\*.*?(?:\*\/|$)/;
  const syntax = new RegExp(`(?<comment>${comment.source})|(?<string>'(?:[^'\\\\]|\\\\.)*'|"(?:[^"\\\\]|\\\\.)*"|\`[^\`]*\`)|(?<number>\\b(?:0x[\\da-f]+|\\d+(?:\\.\\d+)?)\\b|#[\\da-f]{3,8}\\b)|(?<word>[\\p{L}_$][\\p{L}\\d_$]*)`, 'giu');
  return (line) => {
    const tokens: Token[] = [];
    let end = 0;
    for (const match of line.matchAll(syntax)) {
      const [text] = match;
      const { comment: isComment, string, number, word } = match.groups!;
      const next = line[match.index + text.length];
      const color = isComment ? 'text-[#78859c] italic' : string ? 'text-[#a5d890]' : number || /^(true|false|null|None|True|False)$/.test(text) ? 'text-[#ffb985]'
        : word && keyword.test(word) ? 'text-[#c599fc]' : next === '(' ? 'text-[#7dc6ff]' : line[match.index - 1] === '.' ? 'text-[#89d9dd]' : /^\p{Lu}/u.test(text) ? 'text-[#ffcf91]' : '';
      if (match.index > end) tokens.push({ text: line.slice(end, match.index), color: '' });
      tokens.push({ text, color });
      end = match.index + text.length;
    }
    if (end < line.length || !tokens.length) tokens.push({ text: line.slice(end), color: '' });
    return tokens;
  };
}
