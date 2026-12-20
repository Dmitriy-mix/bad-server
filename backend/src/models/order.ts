/* eslint-disable prefer-arrow-callback */
import mongoose, { Document, Schema, Types } from 'mongoose'
import validator from 'validator'
import { PaymentType, phoneRegExp } from '../middlewares/validations'
import Counter from './counter'
import User from './user'

export enum StatusType {
    Cancelled = 'cancelled',
    Completed = 'completed',
    New = 'new',
    Delivering = 'delivering',
}

export interface IOrder extends Document {
    id: Types.ObjectId
    orderNumber: number
    status: string
    totalAmount: number
    products: Types.ObjectId[]
    payment: PaymentType
    customer: Types.ObjectId
    deliveryAddress: string
    phone: string
    comment: string
    email: string
}

const orderSchema: Schema = new Schema(
    {
        orderNumber: {
            type: Number,
            unique: true,
        },
        status: {
            type: String,
            enum: Object.values(StatusType),
            default: StatusType.New,
        },
        totalAmount: {
            type: Number,
            required: true,
            min: [0, 'Сумма заказа не может быть отрицательной'],
        },
        products: [
            {
                type: Types.ObjectId,
                ref: 'product',
            },
        ],
        payment: {
            type: String,
            enum: Object.values(PaymentType),
            required: true,
        },
        customer: {
            type: Types.ObjectId,
            ref: 'user',
            required: true,
        },
        deliveryAddress: {
            type: String,
            maxlength: [500, 'Максимальная длина поля "deliveryAddress" - 500'],
        },
        email: {
            type: String,
            required: [true, 'Поле "email" должно быть заполнено'],
            validate: {
                validator: (v: string) => validator.isEmail(v),
                message: 'Поле "email" должно быть валидным email-адресом',
            },
        },
        phone: {
            type: String,
            required: [true, 'Поле "phone" должно быть заполнено'],
            validate: {
                validator: (v: string) => phoneRegExp.test(v),
                message: 'Поле "phone" должно быть валидным телефоном.',
            },
        },
        comment: {
            type: String,
            default: '',
            maxlength: [1000, 'Максимальная длина поля "comment" - 1000'],
        },
    },
    { versionKey: false, timestamps: true }
)

orderSchema.pre('save', async function incrementOrderNumber() {
    const order = this

    if (order.isNew) {
        const counter = await Counter.findOneAndUpdate(
            {},
            { $inc: { sequenceValue: 1 } },
            { new: true, upsert: true }
        )

        if (!counter) {
            throw new Error('Не удалось получить значение из счетчика')
        }

        order.orderNumber = counter.sequenceValue
    }
})

orderSchema.post('save', async function updateUserStats(doc) {
    const user = await User.findById(doc.customer)
    if (user) {
        user.orders.push(doc._id as Types.ObjectId)
        await user.save()
        await user.calculateOrderStats()
    }
})

orderSchema.post('findOneAndDelete', async function updateUserStats(order) {
    const user = await User.findByIdAndUpdate(order.customer, {
        $pull: { orders: order._id },
    })
    if (user) {
        await user.calculateOrderStats()
    }
})

export default mongoose.model<IOrder>('order', orderSchema)
