import { NextFunction, Request, Response } from 'express'
import { QueryFilter, Error as MongooseError, Types } from 'mongoose'
import BadRequestError from '../errors/bad-request-error'
import NotFoundError from '../errors/not-found-error'
import Order, { IOrder } from '../models/order'
import Product, { IProduct } from '../models/product'
import User from '../models/user'
import escapeRegExp from '../utils/escapeRegExp'

const ALLOWED_STATUSES = ['pending', 'delivering', 'completed', 'cancelled']
const ALLOWED_SORT_FIELDS = [
    'createdAt',
    'totalAmount',
    'orderNumber',
    'status',
]

// GET /orders
export const getOrders = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        const queryKeys = [
            'page',
            'limit',
            'sortField',
            'sortOrder',
            'status',
            'totalAmountFrom',
            'totalAmountTo',
            'orderDateFrom',
            'orderDateTo',
            'search',
        ]

        for (const key of queryKeys) {
            const value = req.query[key]
            if (value !== undefined && typeof value !== 'string') {
                return next(new BadRequestError('Невалидный параметр запроса'))
            }
        }

        const {
            page = 1,
            limit = 10,
            sortField = 'createdAt',
            sortOrder = 'desc',
            status,
            totalAmountFrom,
            totalAmountTo,
            orderDateFrom,
            orderDateTo,
            search,
        } = req.query

        const pageNum = Math.max(1, Number(page) || 1)
        const limitNum = Math.min(10, Math.max(1, Number(limit) || 10))

        const filters: QueryFilter<Partial<IOrder>> = {}

        if (
            status &&
            typeof status === 'string' &&
            ALLOWED_STATUSES.includes(status)
        ) {
            filters.status = status
        }

        if (totalAmountFrom) {
            const existing = filters.totalAmount as
                Record<string, unknown> | undefined
            filters.totalAmount = {
                ...(existing ?? {}),
                $gte: Number(totalAmountFrom),
            }
        }

        if (totalAmountTo) {
            const existing = filters.totalAmount as
                Record<string, unknown> | undefined
            filters.totalAmount = {
                ...(existing ?? {}),
                $lte: Number(totalAmountTo),
            }
        }

        if (orderDateFrom) {
            const existing = filters.createdAt as
                Record<string, unknown> | undefined
            filters.createdAt = {
                ...(existing ?? {}),
                $gte: new Date(orderDateFrom as string),
            }
        }

        if (orderDateTo) {
            const existing = filters.createdAt as
                Record<string, unknown> | undefined
            filters.createdAt = {
                ...(existing ?? {}),
                $lte: new Date(orderDateTo as string),
            }
        }

        const aggregatePipeline: any[] = [
            { $match: filters },
            {
                $lookup: {
                    from: 'products',
                    localField: 'products',
                    foreignField: '_id',
                    as: 'products',
                },
            },
            {
                $lookup: {
                    from: 'users',
                    localField: 'customer',
                    foreignField: '_id',
                    as: 'customer',
                },
            },
            { $unwind: '$customer' },
            { $unwind: '$products' },
        ]

        if (search) {
            const searchRegex = new RegExp(escapeRegExp(search as string), 'i')
            const searchNumber = Number(search)

            const searchConditions: any[] = [{ 'products.title': searchRegex }]

            if (!Number.isNaN(searchNumber)) {
                searchConditions.push({ orderNumber: searchNumber })
            }

            aggregatePipeline.push({
                $match: {
                    $or: searchConditions,
                },
            })

            filters.$or = searchConditions
        }

        const sortFieldSafe = ALLOWED_SORT_FIELDS.includes(sortField as string)
            ? (sortField as string)
            : 'createdAt'

        const sort: { [key: string]: 1 | -1 } = {
            [sortFieldSafe]: sortOrder === 'desc' ? -1 : 1,
        }

        aggregatePipeline.push(
            { $sort: sort },
            { $skip: (pageNum - 1) * limitNum },
            { $limit: limitNum },
            {
                $group: {
                    _id: '$_id',
                    orderNumber: { $first: '$orderNumber' },
                    status: { $first: '$status' },
                    totalAmount: { $first: '$totalAmount' },
                    products: { $push: '$products' },
                    customer: { $first: '$customer' },
                    createdAt: { $first: '$createdAt' },
                },
            }
        )

        const orders = await Order.aggregate(aggregatePipeline)
        const totalOrders = await Order.countDocuments(filters)
        const totalPages = Math.ceil(totalOrders / limitNum)

        res.status(200).json({
            orders,
            pagination: {
                totalOrders,
                totalPages,
                currentPage: pageNum,
                pageSize: limitNum,
            },
        })
    } catch (error) {
        next(error)
    }
}

export const getOrdersCurrentUser = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        const userId = res.locals.user._id
        const { search, page = 1, limit = 5 } = req.query

        const pageNum = Math.max(1, Number(page) || 1)
        const limitNum = Math.min(10, Math.max(1, Number(limit) || 10))

        const options = {
            skip: (pageNum - 1) * limitNum,
            limit: limitNum,
        }

        const user = await User.findById(userId)
            .populate({
                path: 'orders',
                populate: [
                    {
                        path: 'products',
                    },
                    {
                        path: 'customer',
                    },
                ],
            })
            .orFail(
                () =>
                    new NotFoundError(
                        'Пользователь по заданному id отсутствует в базе'
                    )
            )

        let orders = user.orders as unknown as IOrder[]

        if (search) {
            const searchRegex = new RegExp(escapeRegExp(search as string), 'i')
            const searchNumber = Number(search)
            const products = await Product.find({ title: searchRegex })
            const productIds = products.map((product) => product._id)

            orders = orders.filter((order) => {
                const matchesProductTitle = order.products.some((product) =>
                    productIds.some((id) => id.equals(product._id))
                )
                const matchesOrderNumber =
                    !Number.isNaN(searchNumber) &&
                    order.orderNumber === searchNumber

                return matchesOrderNumber || matchesProductTitle
            })
        }

        const totalOrders = orders.length
        const totalPages = Math.ceil(totalOrders / limitNum)

        orders = orders.slice(options.skip, options.skip + options.limit)

        return res.send({
            orders,
            pagination: {
                totalOrders,
                totalPages,
                currentPage: pageNum,
                pageSize: limitNum,
            },
        })
    } catch (error) {
        next(error)
    }
}

// GET order by number
export const getOrderByNumber = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        const orderNumber = Number(req.params.orderNumber)
        if (Number.isNaN(orderNumber)) {
            return next(new BadRequestError('Невалидный номер заказа'))
        }

        const order = await Order.findOne({
            orderNumber,
        })
            .populate(['customer', 'products'])
            .orFail(
                () =>
                    new NotFoundError(
                        'Заказ по заданному id отсутствует в базе'
                    )
            )
        return res.status(200).json(order)
    } catch (error) {
        if (error instanceof MongooseError.CastError) {
            return next(new BadRequestError('Передан не валидный ID заказа'))
        }
        return next(error)
    }
}

export const getOrderCurrentUserByNumber = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    const userId = res.locals.user._id
    try {
        const orderNumber = Number(req.params.orderNumber)
        if (Number.isNaN(orderNumber)) {
            return next(new BadRequestError('Невалидный номер заказа'))
        }

        const order = await Order.findOne({
            orderNumber,
        })
            .populate(['customer', 'products'])
            .orFail(
                () =>
                    new NotFoundError(
                        'Заказ по заданному id отсутствует в базе'
                    )
            )
        if (!order.customer._id.equals(userId)) {
            return next(
                new NotFoundError('Заказ по заданному id отсутствует в базе')
            )
        }
        return res.status(200).json(order)
    } catch (error) {
        if (error instanceof MongooseError.CastError) {
            return next(new BadRequestError('Передан не валидный ID заказа'))
        }
        return next(error)
    }
}

// POST /order
export const createOrder = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        const basket: IProduct[] = []
        const userId = res.locals.user._id
        const { address, payment, phone, total, email, items, comment } =
            req.body

        if (total <= 0) {
            return next(
                new BadRequestError('Сумма заказа должна быть положительной')
            )
        }

        const products = await Product.find<IProduct>({ _id: { $in: items } })

        for (let i = 0; i < items.length; i += 1) {
            const id = items[i]
            const product = products.find((p) => p._id.equals(id))
            if (!product) {
                return next(new BadRequestError(`Товар с id ${id} не найден`))
            }
            if (product.price === null) {
                return next(
                    new BadRequestError(`Товар с id ${id} не продается`)
                )
            }
            basket.push(product)
        }

        const totalBasket = basket.reduce((a, c) => a + c.price, 0)
        if (totalBasket !== total) {
            return next(new BadRequestError('Неверная сумма заказа'))
        }

        const cleanComment = comment ? comment.replace(/</g, '&lt;').replace(/>/g, '&gt;') : comment

        const newOrder = new Order({
            totalAmount: total,
            products: items,
            payment,
            phone,
            email,
            comment: cleanComment,
            customer: userId,
            deliveryAddress: address,
        })
        const populateOrder = await newOrder.populate(['customer', 'products'])
        await populateOrder.save()

        return res.status(200).json(populateOrder)
    } catch (error) {
        if (error instanceof MongooseError.ValidationError) {
            return next(new BadRequestError(error.message))
        }
        return next(error)
    }
}

// PATCH /order
export const updateOrder = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        const { status } = req.body
        if (!ALLOWED_STATUSES.includes(status)) {
            return next(new BadRequestError('Невалидный статус заказа'))
        }

        const orderNumber = Number(req.params.orderNumber)
        if (Number.isNaN(orderNumber)) {
            return next(new BadRequestError('Невалидный номер заказа'))
        }

        const updatedOrder = await Order.findOneAndUpdate(
            { orderNumber },
            { status },
            { new: true, runValidators: true }
        )
            .orFail(
                () =>
                    new NotFoundError(
                        'Заказ по заданному id отсутствует в базе'
                    )
            )
            .populate(['customer', 'products'])
        return res.status(200).json(updatedOrder)
    } catch (error) {
        if (error instanceof MongooseError.ValidationError) {
            return next(new BadRequestError(error.message))
        }
        if (error instanceof MongooseError.CastError) {
            return next(new BadRequestError('Передан не валидный ID заказа'))
        }
        return next(error)
    }
}

// DELETE /order
export const deleteOrder = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        if (!Types.ObjectId.isValid(req.params.id)) {
            return next(new BadRequestError('Передан не валидный ID заказа'))
        }

        const deletedOrder = await Order.findByIdAndDelete(req.params.id)
            .orFail(
                () =>
                    new NotFoundError(
                        'Заказ по заданному id отсутствует в базе'
                    )
            )
            .populate(['customer', 'products'])
        return res.status(200).json(deletedOrder)
    } catch (error) {
        if (error instanceof MongooseError.CastError) {
            return next(new BadRequestError('Передан не валидный ID заказа'))
        }
        return next(error)
    }
}
