import { NextFunction, Request, Response } from 'express'
import { constants } from 'http2'
import { Error as MongooseError } from 'mongoose'
import { join, basename } from 'path'
import { unlink } from 'fs/promises'
import BadRequestError from '../errors/bad-request-error'
import ConflictError from '../errors/conflict-error'
import NotFoundError from '../errors/not-found-error'
import Product from '../models/product'
import movingFile from '../utils/movingFile'

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg|gif)$/i

const UPLOAD_PATH = process.env.UPLOAD_PATH || ''
const UPLOAD_PATH_TEMP = process.env.UPLOAD_PATH_TEMP || ''

if (
    UPLOAD_PATH.includes('..') ||
    UPLOAD_PATH.includes('/') ||
    UPLOAD_PATH_TEMP.includes('..') ||
    UPLOAD_PATH_TEMP.includes('/')
) {
    throw new Error(
        'UPLOAD_PATH или UPLOAD_PATH_TEMP содержат недопустимые символы'
    )
}

// GET /product
const getProducts = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { page = 1, limit = 5 } = req.query

        const pageNum = Math.max(1, Number(page) || 1)
        const limitNum = Math.min(100, Math.max(1, Number(limit) || 10))

        const options = {
            skip: (pageNum - 1) * limitNum,
            limit: limitNum,
        }

        const products = await Product.find({}, null, options)
        const totalProducts = await Product.countDocuments({})
        const totalPages = Math.ceil(totalProducts / limitNum)

        return res.send({
            items: products,
            pagination: {
                totalProducts,
                totalPages,
                currentPage: pageNum,
                pageSize: limitNum,
            },
        })
    } catch (err) {
        return next(err)
    }
}

// POST /product
const createProduct = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        const { description, category, price, title, image } = req.body

        if (image?.fileName) {
            const safeName = basename(image.fileName)
            if (safeName !== image.fileName || !UUID_REGEX.test(safeName)) {
                return next(new BadRequestError('Невалидное имя файла'))
            }

            await movingFile(
                safeName,
                join(__dirname, `../public/${UPLOAD_PATH_TEMP}`),
                join(__dirname, `../public/${UPLOAD_PATH}`)
            )
        }

        const product = await Product.create({
            description,
            image,
            category,
            price,
            title,
        })
        return res.status(constants.HTTP_STATUS_CREATED).send(product)
    } catch (error) {
        if (error instanceof MongooseError.ValidationError) {
            return next(new BadRequestError(error.message))
        }
        if (error instanceof Error && error.message.includes('E11000')) {
            return next(
                new ConflictError('Товар с таким заголовком уже существует')
            )
        }
        return next(error)
    }
}

// PATCH /product/:productId
const updateProduct = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        const { productId } = req.params
        const { title, description, category, price, image } = req.body

        if (image?.fileName) {
            const safeName = basename(image.fileName)
            if (safeName !== image.fileName || !UUID_REGEX.test(safeName)) {
                return next(new BadRequestError('Невалидное имя файла'))
            }

            await movingFile(
                safeName,
                join(__dirname, `../public/${UPLOAD_PATH_TEMP}`),
                join(__dirname, `../public/${UPLOAD_PATH}`)
            )
        }

        const updateData: Record<string, unknown> = {}
        if (title !== undefined) updateData.title = title
        if (description !== undefined) updateData.description = description
        if (category !== undefined) updateData.category = category
        if (price !== undefined) updateData.price = price
        if (image !== undefined) updateData.image = image

        const product = await Product.findByIdAndUpdate(
            productId,
            { $set: updateData },
            { runValidators: true, new: true }
        ).orFail(() => new NotFoundError('Нет товара по заданному id'))
        return res.send(product)
    } catch (error) {
        if (error instanceof MongooseError.ValidationError) {
            return next(new BadRequestError(error.message))
        }
        if (error instanceof MongooseError.CastError) {
            return next(new BadRequestError('Передан не валидный ID товара'))
        }
        if (error instanceof Error && error.message.includes('E11000')) {
            return next(
                new ConflictError('Товар с таким заголовком уже существует')
            )
        }
        return next(error)
    }
}

// DELETE /product/:productId
const deleteProduct = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        const { productId } = req.params
        const product = await Product.findByIdAndDelete(productId).orFail(
            () => new NotFoundError('Нет товара по заданному id')
        )

        if (product.image?.fileName) {
            const imagePath = join(
                __dirname,
                `../public/${UPLOAD_PATH}`,
                product.image.fileName
            )
            await unlink(imagePath).catch(() => {})
        }

        return res.send(product)
    } catch (error) {
        if (error instanceof MongooseError.CastError) {
            return next(new BadRequestError('Передан не валидный ID товара'))
        }
        return next(error)
    }
}

export { createProduct, deleteProduct, getProducts, updateProduct }
