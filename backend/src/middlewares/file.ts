import { Request, Express } from 'express'
import multer, { FileFilterCallback } from 'multer'
import { mkdirSync } from 'fs'
import { join } from 'path'
import { randomUUID } from 'crypto'

type DestinationCallback = (error: Error | null, destination: string) => void
type FileNameCallback = (error: Error | null, filename: string) => void

const MIME_TO_EXT: Record<string, string> = {
    'image/png': '.png',
    'image/jpg': '.jpg',
    'image/jpeg': '.jpeg',
    'image/gif': '.gif',
}

const tempDir = process.env.UPLOAD_PATH_TEMP || ''
if (tempDir.includes('..') || tempDir.includes('/') || tempDir.includes('\\')) {
    throw new Error('UPLOAD_PATH_TEMP содержит недопустимые символы')
}

const destinationPath = join(
    __dirname,
    tempDir ? `../public/${tempDir}` : '../public'
)

mkdirSync(destinationPath, { recursive: true })

const storage = multer.diskStorage({
    destination: (
        _req: Request,
        _file: Express.Multer.File,
        cb: DestinationCallback
    ) => {
        cb(null, destinationPath)
    },

    filename: (
        _req: Request,
        file: Express.Multer.File,
        cb: FileNameCallback
    ) => {
        const ext = MIME_TO_EXT[file.mimetype] ?? '.bin'
        cb(null, `${randomUUID()}${ext}`)
    },
})

const fileFilter = (
    _req: Request,
    file: Express.Multer.File,
    cb: FileFilterCallback
) => {
    if (!MIME_TO_EXT[file.mimetype]) {
        return cb(null, false)
    }

    return cb(null, true)
}

export default multer({
    storage,
    fileFilter,
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1,
    },
})
