import { paymentSchema, paymentQuerySchema, paymentFNFSchema } from '@repo/validators';
import { asyncHandler } from '../utils/common/asyncHandler.js';
import { getActor } from '../utils/common/actor.js';
import * as paymentService from '../services/payment.service.js';

/** @route POST /api/payments  @access Private (Manager and above) */
export const createPayment = asyncHandler(async (req, res) => {
    const input = paymentSchema.parse(req.body);
    const payment = await paymentService.createPayment(getActor(req), input);
    res.status(201).json({ success: true, data: payment, message: 'Payment recorded successfully' });
});

/** @route POST /api/payments/full-and-final  @access Private (Manager and above) */
export const createFullAndFinalPayment = asyncHandler(async (req, res) => {
    const input = paymentFNFSchema.parse(req.body);
    const payment = await paymentService.createFullAndFinalPayment(getActor(req), input);
    res.status(201).json({ success: true, data: payment, message: 'Full and final payment recorded successfully' });
});

/** @route GET /api/payments/outstanding-items  @access Private */
export const getOutstandingItems = asyncHandler(async (req, res) => {
    const items = await paymentService.getOutstandingItems(getActor(req), req.query);
    res.status(200).json({ success: true, data: items });
});

/** @route GET /api/payments/outstanding-summary  @access Private */
export const getOutstandingSummary = asyncHandler(async (req, res) => {
    const result = await paymentService.getOutstandingSummary(getActor(req), req.query);
    res.status(200).json({ success: true, data: result });
});

/** @route GET /api/payments  @access Private (Manager and above) */
export const getPayments = asyncHandler(async (req, res) => {
    const filters = paymentQuerySchema.parse(req.query);
    const { data, pagination } = await paymentService.getPayments(getActor(req), filters);
    res.json({ success: true, data, pagination });
});

/** @route GET /api/payments/:id  @access Private (Manager and above) */
export const getPaymentById = asyncHandler(async (req, res) => {
    const payment = await paymentService.getPaymentById(getActor(req), req.params.id);
    res.json({ success: true, data: payment });
});

/** @route GET /api/payments/stats  @access Private (Admin) */
export const getPaymentStats = asyncHandler(async (req, res) => {
    const stats = await paymentService.getPaymentStats(getActor(req));
    res.json({ success: true, data: stats });
});