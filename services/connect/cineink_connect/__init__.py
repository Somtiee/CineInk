"""CINEINK Connect: the local companion that links a CineInk Studio tab to the user's own GPU worker.

Runs on the user's computer, binds to loopback only, and never sends SSH keys, worker tokens or
provider credentials anywhere except to the worker the user chose (through an SSH tunnel or loopback).
"""
__version__ = "0.2.2"
