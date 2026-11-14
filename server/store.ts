import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/**
 * Lo que el monitor guarda por su cuenta: cuentas y proyectos vinculados. Las métricas no
 * están acá: viven en cada proyecto y se piden en el momento.
 *
 * Es un archivo JSON. Son pocas cuentas y pocos proyectos, se lee entero al arrancar y se
 * reescribe en cada cambio (a un temporal que después se renombra, para no dejarlo a medias
 * si el proceso se corta).
 */

export type Role = 'admin' | 'member'

export type User = {
  id: string
  username: string
  role: Role
  salt: string
  hash: string
  /** Sube cuando cambia la contraseña: las sesiones emitidas antes dejan de valer. */
  tokenVersion: number
  createdAt: number
}

export type Project = {
  id: string
  name: string
  /** Raíz del backend del proyecto; el monitor le agrega /telemetry/... */
  baseUrl: string
  /** Clave de lectura que el proyecto exige en X-Monitor-Key, si exige alguna. */
  key: string | null
  createdAt: number
}

type Data = {
  /** Con esto se firman las sesiones. */
  secret: string
  users: User[]
  projects: Project[]
}

export const nuevoId = (): string => randomBytes(8).toString('hex')

export class Store {
  readonly data: Data
  private readonly file: string | null

  /** Sin archivo todo queda en memoria (para los tests). */
  constructor(file: string | null, secret?: string) {
    this.file = file
    let data: Data | null = null
    if (file && existsSync(file)) {
      data = JSON.parse(readFileSync(file, 'utf8')) as Data
    }
    this.data = data ?? { secret: secret ?? randomBytes(32).toString('hex'), users: [], projects: [] }
    // Un secreto fijo por entorno gana: así varias réplicas comparten sesiones.
    if (secret) this.data.secret = secret
    if (!data) this.save()
  }

  save(): void {
    if (!this.file) return
    mkdirSync(dirname(this.file), { recursive: true })
    const temporal = `${this.file}.tmp`
    writeFileSync(temporal, JSON.stringify(this.data, null, 2), { mode: 0o600 })
    renameSync(temporal, this.file)
  }

  userById(id: string): User | undefined {
    return this.data.users.find((u) => u.id === id)
  }

  userByName(username: string): User | undefined {
    return this.data.users.find((u) => u.username === username)
  }

  projectById(id: string): Project | undefined {
    return this.data.projects.find((p) => p.id === id)
  }

  admins(): number {
    return this.data.users.filter((u) => u.role === 'admin').length
  }
}
