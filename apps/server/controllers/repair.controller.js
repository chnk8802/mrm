import {
  repairSchema, repairUpdateSchema, repairQuerySchema,
  assignTechnicianSchema, statusUpdateSchema, pickupSchema,
} from "@repo/validators";
import { asyncHandler } from "../utils/common/asyncHandler.js";
import { getActor } from "../utils/common/actor.js";
import * as repairService from "../services/repair.service.js";

/**
 * @desc Create a new repair order
 * @route POST /api/repairs
 * @access Private (Admin/Staff)
 */
export const createRepair = asyncHandler(async (req, res) => {
  const input = repairSchema.parse(req.body);
  const repair = await repairService.createRepair(getActor(req), input);
  res.status(201).json({ success: true, data: repair, message: "Repair order created successfully" });
});

/**
 * @desc  Get all repairs with pagination, sorting, and filtering
 * @route GET /api/repairs
 * @access Private (Admin/Staff/Technician)
 */
export const getRepairs = asyncHandler(async (req, res) => {
  const filters = repairQuerySchema.parse(req.query);
  const { data, pagination } = await repairService.getRepairs(getActor(req), filters);
  res.json({ success: true, data, pagination });
});

/**
 * @desc    Get single repair by ID
 * @route   GET /api/repairs/:id
 * @access  Private (Admin/Staff/Technician)
 */
export const getRepairById = asyncHandler(async (req, res) => {
  const repair = await repairService.getRepairById(getActor(req), req.params.id);
  res.json({ success: true, data: repair });
});

/**
 * @desc    Update a repair
 * @route   PUT /api/repairs/:id
 * @access  Private (Admin/Staff)
 */
export const updateRepair = asyncHandler(async (req, res) => {
  const input = repairUpdateSchema.parse(req.body);
  const repair = await repairService.updateRepair(getActor(req), req.params.id, input);
  res.json({ success: true, data: repair, message: "Repair updated successfully" });
});

/**
 * @desc    Assign a technician to a repair order
 * @route   PUT /api/repairs/:id/assign
 * @access  Private (Admin/Staff)
 */
export const assignTechnician = asyncHandler(async (req, res) => {
  const { technicianId } = assignTechnicianSchema.parse(req.body);
  const repair = await repairService.assignTechnician(getActor(req), req.params.id, technicianId);
  res.json({ success: true, data: repair, message: "Technician assigned successfully" });
});

/**
 * @desc    Update repair status
 * @route   PATCH /api/repairs/:id/status
 * @access  Private (Admin/Staff)
 */
export const updateRepairStatus = asyncHandler(async (req, res) => {
  const { status } = statusUpdateSchema.parse(req.body);
  const repair = await repairService.updateRepairStatus(getActor(req), req.params.id, status);
  res.json({ success: true, data: repair, message: `Status updated to '${status}'` });
});

/**
 * @desc    Mark device as picked up
 * @route   PATCH /api/repairs/:id/pickup
 * @access  Private (Admin/Staff)
 */
export const pickupRepair = asyncHandler(async (req, res) => {
  const { pickedUpAt } = pickupSchema.parse(req.body);
  const repair = await repairService.pickupRepair(getActor(req), req.params.id, pickedUpAt);
  res.json({ success: true, data: repair, message: "Device picked up successfully" });
});

/**
 * @desc    Get repair statistics
 * @route   GET /api/repairs/stats
 * @access  Private (Admin)
 */
export const getRepairStats = asyncHandler(async (req, res) => {
  const stats = await repairService.getRepairStats(getActor(req));
  res.json({ success: true, data: stats });
});

/**
 * @desc    Soft delete a repair
 * @route   DELETE /api/repairs/:id
 * @access  Private (Admin only)
 */
export const deleteRepair = asyncHandler(async (req, res) => {
  await repairService.deleteRepair(getActor(req), req.params.id);
  res.json({ success: true, message: "Repair deleted successfully" });
});