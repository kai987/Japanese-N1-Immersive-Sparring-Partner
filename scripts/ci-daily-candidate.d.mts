type Source = {root:string; date:string; refresh:boolean; capture:string; archive:string}
type Binding = {digest:string; tree:string}
export function pack(args:Source): Binding
export function restore(args:Source & Binding & {commit:string}): void
