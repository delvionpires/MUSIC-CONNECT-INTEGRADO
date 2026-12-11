// Entrega externa desativada no ambiente isolado.
export type NotificationPermissionState='granted'|'denied'|'default'|'unsupported'
export const getNotificationPermissionStatus=():NotificationPermissionState=>'unsupported'
export const requestNotificationPermission=async (_uid?:string)=>getNotificationPermissionStatus()
