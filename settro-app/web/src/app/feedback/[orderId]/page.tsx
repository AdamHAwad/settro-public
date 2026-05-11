"use client";

import { useState, useEffect, use } from "react";
import { Loader2, Star, CheckCircle, ExternalLink } from "lucide-react";

interface OrderInfo {
  orderId: string;
  restaurantName: string;
  customerName: string | null;
  alreadySubmitted: boolean;
  rating?: number;
}

interface ReviewLink {
  platform: string;
  url: string;
}

interface SubmitResponse {
  success: boolean;
  restaurantName?: string;
  reviewRequest?: {
    message: string;
    links: ReviewLink[];
  };
}

type PageState = "loading" | "form" | "submitting" | "thankyou" | "already_submitted" | "error";

export default function FeedbackPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params);
  const [pageState, setPageState] = useState<PageState>("loading");
  const [orderInfo, setOrderInfo] = useState<OrderInfo | null>(null);
  const [rating, setRating] = useState<number>(0);
  const [hoveredStar, setHoveredStar] = useState<number>(0);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reviewLinks, setReviewLinks] = useState<ReviewLink[]>([]);
  const [restaurantName, setRestaurantName] = useState("");

  useEffect(() => {
    async function fetchOrder() {
      try {
        const response = await fetch(`/api/feedback/${orderId}`);
        if (!response.ok) {
          setError("This feedback link is no longer valid.");
          setPageState("error");
          return;
        }

        const data: OrderInfo = await response.json();

        if (data.alreadySubmitted) {
          setOrderInfo(data);
          setRestaurantName(data.restaurantName || "");
          setPageState("already_submitted");
          return;
        }

        setOrderInfo(data);
        setRestaurantName(data.restaurantName || "Restaurant");
        setPageState("form");
      } catch {
        setError("Something went wrong. Please try again later.");
        setPageState("error");
      }
    }

    fetchOrder();
  }, [orderId]);

  const handleSubmit = async () => {
    if (rating === 0) return;

    setPageState("submitting");

    try {
      const response = await fetch(`/api/feedback/${orderId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, comment: comment.trim() || null }),
      });

      if (!response.ok) {
        const data = await response.json();
        setError(data.error || "Failed to submit feedback.");
        setPageState("error");
        return;
      }

      const data: SubmitResponse = await response.json();

      if (data.restaurantName) {
        setRestaurantName(data.restaurantName);
      }

      if (data.reviewRequest?.links) {
        setReviewLinks(data.reviewRequest.links);
      }

      setPageState("thankyou");
    } catch {
      setError("Something went wrong. Please try again later.");
      setPageState("error");
    }
  };

  if (pageState === "loading") {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (pageState === "error") {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="card max-w-md w-full text-center p-8">
          <p className="text-text-secondary">{error}</p>
        </div>
      </div>
    );
  }

  if (pageState === "already_submitted") {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="card max-w-md w-full text-center p-8">
          <CheckCircle className="w-12 h-12 text-success mx-auto mb-4" />
          <h1 className="text-xl font-semibold text-text-primary mb-2">
            Feedback Already Received
          </h1>
          <p className="text-text-secondary">
            Thank you! You&apos;ve already submitted feedback for this order.
          </p>
        </div>
      </div>
    );
  }

  if (pageState === "thankyou") {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="card max-w-md w-full text-center p-8">
          <CheckCircle className="w-12 h-12 text-success mx-auto mb-4" />
          <h1 className="text-xl font-semibold text-text-primary mb-2">
            Thank You!
          </h1>
          <p className="text-text-secondary mb-6">
            Your feedback helps {restaurantName} improve.
          </p>

          {reviewLinks.length > 0 && (
            <div className="border-t border-border pt-6">
              <p className="text-text-primary font-medium mb-4">
                We&apos;re thrilled you had a great experience! Would you mind leaving us a review?
              </p>
              <div className="space-y-3">
                {reviewLinks.map((link) => (
                  <a
                    key={link.platform}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary w-full flex items-center justify-center gap-2"
                  >
                    <ExternalLink className="w-4 h-4" />
                    Review on Google
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="card max-w-md w-full p-8">
        <h1 className="text-xl font-semibold text-text-primary text-center mb-2">
          How was your order?
        </h1>
        <p className="text-text-secondary text-center mb-6">
          {orderInfo?.customerName
            ? `Hi ${orderInfo.customerName}! `
            : ""}
          Rate your experience with {restaurantName}.
        </p>

        {/* Star Rating */}
        <div className="flex justify-center gap-2 mb-6">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              onMouseEnter={() => setHoveredStar(star)}
              onMouseLeave={() => setHoveredStar(0)}
              onClick={() => setRating(star)}
              className="p-1 transition-transform hover:scale-110"
              aria-label={`Rate ${star} star${star !== 1 ? "s" : ""}`}
            >
              <Star
                className={`w-10 h-10 transition-colors ${
                  star <= (hoveredStar || rating)
                    ? "fill-yellow-400 text-yellow-400"
                    : "text-text-muted"
                }`}
              />
            </button>
          ))}
        </div>

        {rating > 0 && (
          <p className="text-center text-sm text-text-muted mb-4">
            {rating === 5
              ? "Amazing!"
              : rating === 4
              ? "Great!"
              : rating === 3
              ? "Good"
              : rating === 2
              ? "Could be better"
              : "Sorry to hear that"}
          </p>
        )}

        {/* Comment */}
        <div className="mb-6">
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Any additional comments? (optional)"
            className="input-field w-full h-24 resize-none"
            maxLength={1000}
          />
        </div>

        {/* Submit Button */}
        <button
          onClick={handleSubmit}
          disabled={rating === 0 || pageState === "submitting"}
          className="btn btn-primary w-full flex items-center justify-center gap-2"
        >
          {pageState === "submitting" ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : null}
          {pageState === "submitting" ? "Submitting..." : "Submit Feedback"}
        </button>
      </div>
    </div>
  );
}
