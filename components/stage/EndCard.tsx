"use client";

import { useMe } from "./me";

/** Closing card for the video: what in the prototype is real Swiggy MCP, and what is simulated for the pilot. */
export default function EndCard({ onClose }: { onClose: () => void }) {
  const sim = !!useMe().me?.sim;
  return (
    <div className="endcard" onClick={onClose}>
      <div className="endcard-inner">
        <h2>
          Hostel Drop: <em>scheduled, pooled delivery</em> inside Swiggy
        </h2>
        <p className="ec-sub">What this prototype runs on</p>
        <div className="ec-cols">
          <div className="ec-col">
            <h3>{sim ? "Built on Swiggy Food MCP tools" : "Real, on Swiggy Food MCP"}</h3>
            {sim && (
              <p className="ec-note">
                Filmed on a local simulator of Swiggy&apos;s documented Food MCP: same tool names, arguments and
                responses; restaurants, menus and prices are invented. Production access was pending with Swiggy.
              </p>
            )}
            <ul>
              <li>
                Restaurants and delivery times near the hostel: <code>search_restaurants</code>
              </li>
              <li>
                Dish search for Drop Buddy and Drop picks: <code>search_menu</code>
              </li>
              <li>
                Restaurant menus: <code>get_restaurant_menu</code>
              </li>
              <li>
                The real cart: <code>update_food_cart</code> · <code>get_food_cart</code> · <code>flush_food_cart</code>
              </li>
              <li>
                Coupons: <code>fetch_food_coupons</code> · <code>apply_food_coupon</code>
              </li>
              <li>
                Address and payment options: <code>get_addresses</code> · <code>get_payment_options</code>
              </li>
              <li>Drop Buddy: an LLM agent that calls these tools</li>
            </ul>
          </div>
          <div className="ec-col">
            <h3>Simulated for the pilot</h3>
            <ul>
              <li>Student Rewards verification and hostel choice</li>
              <li>Mess menus, ratings and the Mess Pulse forecast</li>
              <li>Drop slots, classmates&apos; orders and the fill meter</li>
              <li>Batching into rider runs, kitchen tickets, the rider and OTP hand-off</li>
              <li>
                Joining a Drop is a dry run: <code>place_food_order</code> is never called
              </li>
              <li>The demo clock (one evening in a few minutes)</li>
            </ul>
          </div>
        </div>
        <p className="ec-foot">
          Team Late Night Bytes · IIT Gandhinagar · Swiggy Food for Thought 2.0 · prototype, not for publication
        </p>
      </div>
    </div>
  );
}
