import { NextFunction, Request, Response } from 'express'
import { QueryFilter, Types } from 'mongoose'
import NotFoundError from '../errors/not-found-error'
import Order from '../models/order'
import User, { IUser } from '../models/user'
import escapeRegExp from '../utils/escapeRegExp'
import BadRequestError from '../errors/bad-request-error'

const ALLOWED_SORT_FIELDS = [
    'createdAt',
    'totalAmount',
    'orderCount',
    'lastOrderDate',
    'name',
    'email',
]

// GET /customers
export const getCustomers = async (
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
            'registrationDateFrom',
            'registrationDateTo',
            'lastOrderDateFrom',
            'lastOrderDateTo',
            'totalAmountFrom',
            'totalAmountTo',
            'orderCountFrom',
            'orderCountTo',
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
            registrationDateFrom,
            registrationDateTo,
            lastOrderDateFrom,
            lastOrderDateTo,
            totalAmountFrom,
            totalAmountTo,
            orderCountFrom,
            orderCountTo,
            search,
        } = req.query

        const pageNum = Math.max(1, Number(page) || 1)
        const limitNum = Math.min(10, Math.max(1, Number(limit) || 10))

        const filters: QueryFilter<Partial<IUser>> = {}

        if (registrationDateFrom) {
            filters.createdAt = {
                ...(filters.createdAt as Record<string, unknown> | undefined),
                $gte: new Date(registrationDateFrom as string),
            }
        }

        if (registrationDateTo) {
            const endOfDay = new Date(registrationDateTo as string)
            endOfDay.setHours(23, 59, 59, 999)
            filters.createdAt = {
                ...(filters.createdAt as Record<string, unknown> | undefined),
                $lte: endOfDay,
            }
        }

        if (lastOrderDateFrom) {
            const existing = filters.lastOrderDate as
                Record<string, unknown> | undefined
            filters.lastOrderDate = {
                ...(existing ?? {}),
                $gte: new Date(lastOrderDateFrom as string),
            }
        }

        if (lastOrderDateTo) {
            const endOfDay = new Date(lastOrderDateTo as string)
            endOfDay.setHours(23, 59, 59, 999)
            const existing = filters.lastOrderDate as
                Record<string, unknown> | undefined
            filters.lastOrderDate = {
                ...(existing ?? {}),
                $lte: endOfDay,
            }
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

        if (orderCountFrom) {
            const existing = filters.orderCount as
                Record<string, unknown> | undefined
            filters.orderCount = {
                ...(existing ?? {}),
                $gte: Number(orderCountFrom),
            }
        }

        if (orderCountTo) {
            const existing = filters.orderCount as
                Record<string, unknown> | undefined
            filters.orderCount = {
                ...(existing ?? {}),
                $lte: Number(orderCountTo),
            }
        }

        if (search) {
            const searchRegex = new RegExp(escapeRegExp(search as string), 'i')
            const orders = await Order.find(
                {
                    $or: [{ deliveryAddress: searchRegex }],
                },
                '_id'
            )

            const orderIds = orders.map((order) => order._id)

            filters.$or = [
                { name: searchRegex },
                { lastOrder: { $in: orderIds } },
            ]
        }

        const sortFieldSafe = ALLOWED_SORT_FIELDS.includes(sortField as string)
            ? (sortField as string)
            : 'createdAt'

        const sort: { [key: string]: 1 | -1 } = {
            [sortFieldSafe]: sortOrder === 'desc' ? -1 : 1,
        }

        const options = {
            sort,
            skip: (pageNum - 1) * limitNum,
            limit: limitNum,
        }

        const users = await User.find(filters, null, options).populate([
            'orders',
            {
                path: 'lastOrder',
                populate: {
                    path: 'products',
                },
            },
            {
                path: 'lastOrder',
                populate: {
                    path: 'customer',
                },
            },
        ])

        const totalUsers = await User.countDocuments(filters)
        const totalPages = Math.ceil(totalUsers / limitNum)

        res.status(200).json({
            customers: users,
            pagination: {
                totalUsers,
                totalPages,
                currentPage: pageNum,
                pageSize: limitNum,
            },
        })
    } catch (error) {
        next(error)
    }
}

// GET /customers/:id
export const getCustomerById = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        if (!Types.ObjectId.isValid(req.params.id)) {
            return next(new NotFoundError('Пользователь не найден'))
        }
        const user = await User.findById(req.params.id)
            .populate(['orders', 'lastOrder'])
            .orFail(() => new NotFoundError('Пользователь не найден'))
        return res.status(200).json(user)
    } catch (error) {
        return next(error)
    }
}

// PATCH /customers/:id
export const updateCustomer = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        if (!Types.ObjectId.isValid(req.params.id)) {
            return next(new NotFoundError('Пользователь не найден'))
        }
        const { name, email, phone } = req.body
        const updatedUser = await User.findByIdAndUpdate(
            req.params.id,
            { $set: { name, email, phone } },
            {
                new: true,
                runValidators: true,
            }
        )
            .orFail(
                () =>
                    new NotFoundError(
                        'Пользователь по заданному id отсутствует в базе'
                    )
            )
            .populate(['orders', 'lastOrder'])
        return res.status(200).json(updatedUser)
    } catch (error) {
        return next(error)
    }
}

// DELETE /customers/:id
export const deleteCustomer = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        if (!Types.ObjectId.isValid(req.params.id)) {
            return next(new NotFoundError('Пользователь не найден'))
        }
        const deletedUser = await User.findByIdAndDelete(req.params.id).orFail(
            () =>
                new NotFoundError(
                    'Пользователь по заданному id отсутствует в базе'
                )
        )
        return res.status(200).json(deletedUser)
    } catch (error) {
        return next(error)
    }
}
