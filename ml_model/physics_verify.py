"""
2D RK4 Physics Simulator (Python)
Matches simulation/physics.js so we can measure real Miss Distance in meters.
"""

import math

AIR_DENSITY = 1.225
DRAG_COEFF = 1.05
BOX_AREA = 0.09
GRAVITY = 9.81
TIME_STEP = 0.005


def get_slope(vx, vz, drag_factor, wind_speed_signed):
    rel_vx = vx - wind_speed_signed
    rel_vz = vz
    rel_speed = math.sqrt(rel_vx * rel_vx + rel_vz * rel_vz)

    ax = -drag_factor * rel_speed * rel_vx
    az = -GRAVITY - drag_factor * rel_speed * rel_vz
    return vx, vz, ax, az


def simulate_landing_x(height, drone_speed, box_weight, wind_speed_signed, release_x=0.0):
    dt = TIME_STEP
    drag_factor = (0.5 * AIR_DENSITY * DRAG_COEFF * BOX_AREA) / box_weight

    x = release_x
    z = float(height)
    vx = float(drone_speed)
    vz = 0.0

    step = 0
    while z > 0.0 and step < 20000:
        prev_x = x
        prev_z = z

        k1 = get_slope(vx, vz, drag_factor, wind_speed_signed)
        k2 = get_slope(vx + 0.5 * dt * k1[2], vz + 0.5 * dt * k1[3], drag_factor, wind_speed_signed)
        k3 = get_slope(vx + 0.5 * dt * k2[2], vz + 0.5 * dt * k2[3], drag_factor, wind_speed_signed)
        k4 = get_slope(vx + dt * k3[2], vz + dt * k3[3], drag_factor, wind_speed_signed)

        x = x + (dt / 6.0) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0])
        z = z + (dt / 6.0) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])
        vx = vx + (dt / 6.0) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2])
        vz = vz + (dt / 6.0) * (k1[3] + 2 * k2[3] + 2 * k3[3] + k4[3])
        step = step + 1

        if z <= 0.0:
            fraction = prev_z / (prev_z - z)
            x = prev_x + fraction * (x - prev_x)
            z = 0.0

    return x


def calculate_miss_distance(height, drone_speed, box_weight, wind_speed_signed, predicted_dx, target_x=200.0):
    release_x = target_x - predicted_dx
    landed_x = simulate_landing_x(height, drone_speed, box_weight, wind_speed_signed, release_x=release_x)
    return abs(landed_x - target_x)
