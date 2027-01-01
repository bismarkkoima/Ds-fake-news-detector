// Starts the app once the saved cars have been brought out of storage.
import { store } from './state'
void store.open().then(() => import('./main'))
