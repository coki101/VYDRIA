# VYDRIA

Gestor de archivos con acceso mediante Solana Wallet Standard. Adaptación de [Filecoin Drive](https://github.com/filecoin-project/filecoin-pin-website). Reutiliza el selector de archivos, paneles, ordenación, controles, iconos y navegación de carpetas. Los módulos históricos de Filecoin se conservan como referencia en el repositorio y no se montan en la aplicación.

## Uso

- La portada muestra el CA de Mainnet desde /api/public-config. Solo se puede publicar una dirección mediante /admin y una clave privada de administración. La comprobación de mint SPL no acredita la propiedad del proyecto.
- /app solicita una firma de mensaje, válida una sola vez. La sesión dura una hora y se mantiene en memoria. La wallet no concede permisos de gasto. Usa una contraseña exclusiva para el almacén, distinta de las claves de la wallet.
- Los archivos y nombres se cifran en el navegador. El servidor guarda datos cifrados en SQLite, dirección pública, tamaño, fechas y huellas. Para recuperar un archivo en otro dispositivo se requieren la misma wallet y la contraseña. Perder la contraseña implica perder acceso.
- El límite inicial es de 10 MiB por archivo, 100 MiB por cuenta y 500 MiB en total, con un máximo de 500 y 5000 archivos respectivamente. Se computan también 28 bytes por archivo para el cifrado. Las carpetas se suben archivo a archivo y se pueden descargar en ZIP.
- Compartir crea un enlace de 24 horas con la clave individual en el fragmento. Cualquiera que reciba el enlace puede descargar el archivo. Revocar o borrar no retira copias ya descargadas ni registros públicos.
- Add proof propone una transacción Memo en Solana Mainnet con la huella SHA-256 del archivo cifrado. Es opcional, pública y con comisión en SOL. Solo se marca como confirmada al verificar red, firmante, huella y estado finalizado. El contenido permanece fuera de la cadena.

## Desarrollo y despliegue

Node.js 22.13+ o 24.x. Ejecuta `npm ci`, `npm run test:api`, `npm run package:namecheap` y `npm start`. Usa http://localhost:10000 para la compilación local o HTTPS en el servidor. Configura DATA_DIR fuera del directorio público. Consulta [la guía de cPanel](docs/DEPLOY_NAMECHEAP.md).

Los controles locales de la API usan claves efímeras y respuestas RPC de prueba. No implican una transacción Mainnet, auditoría independiente ni una garantía de disponibilidad del hosting.
