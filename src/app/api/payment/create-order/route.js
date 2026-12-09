import Razorpay from "razorpay";
import { success, failure } from "@/lib/response";
import { acquireIdempotencyLock, releaseIdempotencyLock } from "@/lib/layer1/idempotencyService";
import { createCareEpisode } from "@/lib/layer1/careEpisodeService";
import { evaluateDoctorFollowupAndPricing } from "@/lib/followupPricing";
import { corsHeaders } from "@/lib/cors";

export async function OPTIONS() {
    return new Response("OK", { headers: corsHeaders() });
}
export async function POST(req) {
    try {
        const body = await req.json();
        const { amount, currency = "INR", patient_id, doctor_id, appointment_type, is_follow_up, care_episode_id, idempotency_key } = body;

        let finalAmount = Number(amount);
        let followUpReset = false;
        let followUpEval = null;

        if (doctor_id && patient_id && appointment_type) {
            try {
                followUpEval = await evaluateDoctorFollowupAndPricing({
                    doctorId: doctor_id,
                    patientId: patient_id,
                    appointmentType: appointment_type,
                });
                if (followUpEval?.found) {
                    if (is_follow_up === true && !followUpEval.is_in_followup) {
                        followUpReset = true;
                        finalAmount = Number(followUpEval.applicable_fee);
                    } else if (followUpEval.is_in_followup) {
                        // Follow-up has no additional discount; validate against follow-up fee
                        finalAmount = Number(followUpEval.applicable_fee);
                    } else if (!finalAmount || Number.isNaN(finalAmount)) {
                        finalAmount = Number(followUpEval.applicable_fee);
                    }
                }
            } catch (evalErr) {
                console.warn("create-order follow-up pricing check warning:", evalErr.message);
            }
        }

        if (!finalAmount || finalAmount <= 0) {
            return failure("Amount is required", null, 400);
        }

        let resolvedCareEpisodeId = care_episode_id;
        if (!resolvedCareEpisodeId && patient_id) {
            // Auto-provision a care episode for new booking flows
            try {
                const episodeResult = await createCareEpisode(patient_id, "consultation");
                if (episodeResult.success && episodeResult.data) {
                    resolvedCareEpisodeId = episodeResult.data.id;
                }
            } catch (err) {
                console.warn("Failed to auto-provision care episode in create-order:", err);
            }
        }

        if (!resolvedCareEpisodeId) {
            return failure("care_episode_id could not be resolved or provisioned", null, 400);
        }

        if (!idempotency_key) {
            return failure("idempotency_key is required to prevent duplicate charges", null, 400);
        }

        // 1. Idempotency Guard
        const { isLocked, isDuplicate, responseBody, responseStatus, error } = await acquireIdempotencyLock(
            idempotency_key,
            "/api/payment/create-order",
            resolvedCareEpisodeId
        );

        if (error) return failure("Payment orchestration locked or failed", error, 500);
        
        if (isDuplicate) {
            // Already processed this key, return the exact same response
            return success(
                responseBody?.message || "Payment order retrieved successfully", 
                responseBody?.data, 
                responseStatus
            );
        }

        const instance = new Razorpay({
            key_id: process.env.RAZORPAY_KEY_ID,
            key_secret: process.env.RAZORPAY_KEY_SECRET,
        });

        const options = {
            amount: Math.round(finalAmount * 100), // amount in smallest currency unit (paise)
            currency,
            receipt: `receipt_${Date.now()}`,
        };

        const order = await instance.orders.create(options);

        const successData = { 
            order, 
            care_episode_id: resolvedCareEpisodeId,
            razorpay_key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID,
            follow_up_reset: followUpReset,
            is_in_followup: followUpEval?.is_in_followup ?? false,
            expected_amount: finalAmount,
        };
        const responseMessage = "Payment order created successfully";
        
        // 2. Release Lock with final payload
        await releaseIdempotencyLock(idempotency_key, { message: responseMessage, data: successData }, 200);

        return success(responseMessage, successData, 200);
    } catch (error) {
        console.error("Razorpay order creation error:", error);
        return failure("Failed to create payment order", error.message, 500);
    }
}
