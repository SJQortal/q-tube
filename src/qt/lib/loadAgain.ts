/** The browser remembers that a file did not come and never asks for it again, unless its address is another one. */
export function loadAgain<M>(e: unknown): Promise<M> {
  const url = /https?:\/\/[^\s?]+/.exec(String((e as Error)?.message))?.[0];
  if (!url) throw e;
  return import(/* @vite-ignore */ `${url}?again=${Date.now()}`) as Promise<M>;
}
