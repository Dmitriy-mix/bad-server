import { constants } from 'fs'
import { access, unlink } from 'fs/promises'
import mongoose, { Document } from 'mongoose'
import { basename, join } from 'path'

export interface IFile {
    fileName: string
    originalName: string
}

export interface IProduct extends Document {
    title: string
    image: IFile
    category: string
    description: string
    price: number
}

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg|gif)$/i

const UPLOAD_PATH = process.env.UPLOAD_PATH || ''

async function safeUnlink(fileName: string): Promise<void> {
    const safeName = basename(fileName)
    if (safeName !== fileName || !UUID_REGEX.test(safeName)) {
        return
    }

    const imagePath = join(__dirname, `../public/${UPLOAD_PATH}`, safeName)

    try {
        await access(imagePath, constants.F_OK)
        await unlink(imagePath)
    } catch (err) {
        if (process.env.NODE_ENV !== 'production') {
            console.error(err)
        }
    }
}

const cardsSchema = new mongoose.Schema<IProduct>(
    {
        title: {
            type: String,
            unique: true,
            required: [true, 'Поле "title" должно быть заполнено'],
            minlength: [2, 'Минимальная длина поля "title" - 2'],
            maxlength: [30, 'Максимальная длина поля "title" - 30'],
        },
        image: {
            fileName: {
                type: String,
                required: [true, 'Поле "image.fileName" должно быть заполнено'],
            },
            originalName: {
                type: String,
                maxlength: [
                    255,
                    'Максимальная длина поля "originalName" - 255',
                ],
            },
        },
        category: {
            type: String,
            required: [true, 'Поле "category" должно быть заполнено'],
        },
        description: {
            type: String,
            maxlength: [5000, 'Максимальная длина поля "description" - 5000'],
        },
        price: {
            type: Number,
            default: null,
            min: [0, 'Цена не может быть отрицательной'],
        },
    },
    { versionKey: false }
)

cardsSchema.index({ title: 'text' })

cardsSchema.pre('findOneAndUpdate', async function deleteOldImage() {
    // @ts-ignore
    const updateImage = this.getUpdate().$set?.image
    const docToUpdate = await this.model.findOne(this.getQuery())
    if (updateImage && docToUpdate) {
        await safeUnlink(docToUpdate.image.fileName)
    }
})

cardsSchema.post('findOneAndDelete', async (doc: IProduct) => {
    await safeUnlink(doc.image.fileName)
})

export default mongoose.model<IProduct>('product', cardsSchema)
