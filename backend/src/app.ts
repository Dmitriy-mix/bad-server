import { errors } from 'celebrate'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import 'dotenv/config'
import express, { json, urlencoded } from 'express'
import mongoose from 'mongoose'
import path from 'path'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import mongoSanitize from 'express-mongo-sanitize'
import { DB_ADDRESS, ORIGIN_ALLOW } from './config'
import errorHandler from './middlewares/error-handler'
import serveStatic from './middlewares/serverStatic'
import routes from './routes'
import { doubleCsrfProtection } from './middlewares/csrf'

const { PORT = 3000 } = process.env
const app = express()

app.set('trust proxy', 1)

const limiter = rateLimit({
    windowMs: 60 * 1000,
    max: 100,
    skip: (req) => req.originalUrl.startsWith('/auth/csrf-token') || req.originalUrl.startsWith('/api/auth/csrf-token'),
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Слишком много запросов, попробуйте позже' },
})

app.use(limiter)
app.use(helmet())
app.use(cors({ origin: ORIGIN_ALLOW, credentials: true }))
app.use(cookieParser())
app.use(doubleCsrfProtection)
app.use(urlencoded({ extended: true, limit: '10kb' }))
app.use(json({ limit: '10kb' }))
app.use(mongoSanitize())
app.use(serveStatic(path.join(__dirname, 'public')))
app.use(routes)
app.use(errors())
app.use(errorHandler)

const bootstrap = async () => {
    try {
        await mongoose.connect(DB_ADDRESS)
        await app.listen(PORT, () => console.log('ok'))
    } catch (error) {
        console.error(error)
    }
}

bootstrap()
