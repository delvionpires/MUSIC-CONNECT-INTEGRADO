export const db = Symbol('local')
export enum OperationType {WRITE,UPDATE,DELETE}
export function handleFirestoreError(error:unknown,_operation:OperationType,_path:string){
  alert(error instanceof Error?error.message:'Falha ao salvar')
}
