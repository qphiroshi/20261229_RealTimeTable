declare module 'node:fs' {
  export function existsSync(filePath: string): boolean;
  export function readFileSync(filePath: string, encoding: 'utf8'): string;
  const fsDefault: {
    existsSync: typeof existsSync;
    readFileSync: typeof readFileSync;
  };
  export default fsDefault;
}

declare module 'node:path' {
  export function resolve(...segments: string[]): string;
  const pathDefault: {
    resolve: typeof resolve;
  };
  export default pathDefault;
}
